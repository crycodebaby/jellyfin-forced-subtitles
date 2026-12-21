import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
    readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const digest = value => createHash('sha256').update(value).digest('hex');
const whisper = 'ggml-large-v3-turbo-q5_0.bin';
const labels = new Set(['german', 'foreign', 'song', 'instrumental', 'speechOverMusic']);
const bin = process.env.JFS_FFMPEG_DIR || join(process.env.ProgramFiles || '', 'Jellyfin', 'Server');

export function validateManifest(list) {
    if (!Array.isArray(list) || !list.length) throw new Error('Szenenliste fehlt.');
    for (const [i, scene] of list.entries()) {
        const { path, stream, start, seconds, windows } = scene ?? {};
        if (typeof path !== 'string' || !/^[a-z]:[\\/]/i.test(path) || /^e:/i.test(path) ||
            /[:\x00-\x1f]/.test(path.slice(2)) || !Number.isSafeInteger(stream) || stream < 0 ||
            !Number.isFinite(start) || start < 0 || !Number.isFinite(seconds) || seconds < 1 ||
            start + seconds > 172800 || !Array.isArray(windows) || !windows.length) {
            throw new Error('Ungültige Szene ' + (i + 1) + '. Lokale Quelle außerhalb von E: erforderlich.');
        }
        let last = 0;
        for (const row of windows) {
            if (!Array.isArray(row) || row.length !== 3 || !Number.isFinite(row[0]) || !Number.isFinite(row[1]) ||
                row[0] < last || row[0] >= row[1] || row[1] > seconds || !labels.has(row[2])) {
                throw new Error('Zeitfenster in Szene ' + (i + 1) + ' müssen aufsteigend, getrennt und im Ausschnitt liegen.');
            }
            last = row[1];
        }
    }
    return list;
}

function classify(expected, status) {
    const music = expected === 'song' || expected === 'instrumental';
    const foreign = expected === 'foreign' || expected === 'speechOverMusic';
    if (status === 'music') return music ? 'correctMusic' : 'dialogAsMusic';
    if (status === 'foreign') return foreign ? 'hit' : 'falseAlarm';
    if (status === 'german') return music ? 'musicAsGerman' : foreign ? 'miss' : 'correctGerman';
    return 'review';
}

// Require half of the shorter interval. A stray timestamp touching a boundary
// must not turn a missed line into a hit. This scores detection, not semantics.
export function scoreScene(windows, rows) {
    if (!Array.isArray(rows) || rows.some(c => !Number.isFinite(c?.start) || !Number.isFinite(c.end) ||
        c.start < 0 || c.end <= c.start || !['foreign', 'german', 'unclear', 'overlap', 'music'].includes(c.status) ||
        (c.status === 'foreign' && (typeof c.de !== 'string' || !c.de.trim())))) {
        throw new Error('Ungültige Prüfdaten.');
    }
    const matched = new Map();
    const results = windows.map(([from, to, expected], index) => {
        if (!labels.has(expected)) throw new Error('Unbekannte Referenzklasse.');
        const a = from * 1000, b = to * 1000;
        const cues = rows.filter(c => Math.min(b, c.end) - Math.max(a, c.start) >=
            Math.max(100, Math.min(b - a, c.end - c.start) / 2));
        const cueResults = cues.map(c => {
            if (!matched.has(c)) matched.set(c, []);
            const windowNumbers = matched.get(c);
            windowNumbers.push(index + 1);
            return { id: c.id, status: c.status, result: classify(expected, c.status), windowNumbers };
        });
        // A partial hit cannot hide another pending or missed line.
        const priority = ['falseAlarm', 'dialogAsMusic', 'musicAsGerman', 'miss', 'review', 'hit', 'correctGerman', 'correctMusic'];
        const result = priority.find(name => cueResults.some(c => c.result === name)) ?? 'noSpeech';
        return { from, to, expected, result, cueIds: cues.map(c => c.id), cueResults };
    });
    const outsideWindowRows = rows.filter(c => !matched.has(c)).map(({ id, status, start, end }) =>
        ({ id, status, from: start / 1000, to: end / 1000 }));
    const multiWindowRows = Array.from(matched, ([cue, windowNumbers]) => ({ id: cue.id, windowNumbers }))
        .filter(row => row.windowNumbers.length > 1);
    const readingWarnings = rows.filter(c => c.status === 'foreign' &&
        (c.de.length > 20 * (c.end - c.start) / 1000 || c.de.length > 84 || !!c.reason)).map(c => c.id);
    const auditHolds = rows.filter(c=>c.audit && c.audit !== 'ok').map(c=>c.id);
    const pendingRows = rows.filter(c=>['unclear','overlap'].includes(c.status)).map(c=>c.id);
    return { windows: results, outsideWindowRows, multiWindowRows, readingWarnings, auditHolds, pendingRows,
        outsideWindowDrafts: outsideWindowRows.filter(c => c.status === 'foreign').length };
}

export function score(windows, rows) {
    return scoreScene(windows, rows).windows;
}

export function exitCode(metrics, strict) {
    if (metrics.totals.errors) return 1;
    if (!strict) return 0;
    const correct = new Set(['hit', 'correctGerman', 'correctMusic']);
    return metrics.scenes.some(s => s.outsideWindowDrafts || s.multiWindowRows.length || s.readingWarnings?.length || s.pendingRows?.length ||
        s.windows.some(w => !correct.has(w.result) || w.cueResults.some(c => !correct.has(c.result)))) ? 2 : 0;
}

function execute(cwd, command, args, timeout) {
    const child = spawnSync(command, args, { cwd, windowsHide: true, timeout, encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024, env: { ...process.env, JFS_MUSIC_DIR: join(root, 'tools', 'music'), JFS_MOVIES: join(cwd, 'media') } });
    if (child.error) throw child.error;
    return child;
}

function extract(dir, { path, stream, start, seconds }, clip) {
    if (!lstatSync(path).isFile() || realpathSync.native(path).toLowerCase() !== win32.normalize(path).toLowerCase()) {
        throw new Error('Reguläre lokale Quelle ohne Verknüpfungen erforderlich.');
    }
    const ff = execute(dir, join(bin, 'ffmpeg.exe'), ['-nostdin', '-v', 'error', '-n', '-protocol_whitelist', 'file',
        '-ss', String(start), '-i', path, '-map', '0:' + stream, '-t', String(seconds), '-vn', '-sn', '-dn',
        '-map_metadata', '-1', '-map_chapters', '-1', '-ac', '1', '-ar', '16000', '-c:a', 'alac', clip], 180000);
    if (ff.status !== 0) throw new Error('FFmpeg: ' + ff.stderr.replaceAll(path, '[Quelle]').slice(-500));
    const probe = execute(dir, join(bin, 'ffprobe.exe'), ['-v', 'error', '-show_entries',
        'stream=duration,channels,sample_rate,codec_name', '-of', 'json', clip], 30000);
    const audio = probe.status === 0 && JSON.parse(probe.stdout).streams?.[0];
    if (audio?.codec_name !== 'alac' || audio.channels !== 1 || Number(audio.sample_rate) !== 16000 ||
        !(Math.abs(Number(audio.duration) - seconds) < 0.1)) throw new Error('Tonspur fehlt oder Ausschnitt ist unvollständig.');
}

function analyze(dir, scene, index, entry) {
    const clip = join(dir, 'media', 'scene-' + index + '.mp4');
    extract(dir, scene, clip);
    const input = 'input-' + index + '.json', status = 'status-' + index + '.json';
    writeFileSync(join(dir, input), JSON.stringify([{ path: clip, audioStreamIndex: 0, skipExisting: true }]));
    const child = execute(dir, process.execPath, ['subtitle-queue.mjs', 'analyze', input, status]);
    const report = existsSync(join(dir, status)) && read(join(dir, status));
    const item = report?.items?.[0];
    if (report.running === false && item?.path === clip && item.error?.startsWith('Keine Sprache erkannt.')) {
        entry.lines = 0;
        return scoreScene(scene.windows, []);
    }
    if (child.status !== 0 || report.running !== false || report.stopped || report.error || item?.path !== clip ||
        item.error || item.percent !== 100 || !item.folder || dirname(item.folder) !== join(dir, 'runs', 'queue')) {
        throw new Error(item?.error || report.error || child.stderr.slice(-500) || 'Analyse unvollständig.');
    }
    entry.folder = relative(dir, item.folder);
    const rows = read(join(item.folder, 'review.json'));
    // Exclude volatile paths and group IDs so repeated tests are comparable.
    entry.reviewDigest = digest(JSON.stringify(rows.map(r =>
        [r.start, r.end, r.original, r.language, r.sourceLanguage, r.status, r.de, r.reason])));
    entry.lines = rows.length;
    return scoreScene(scene.windows, rows);
}

// A worker crash can bypass the worker's own WAV cleanup. Stay inside the
// fresh run and never follow directory links while collecting leftovers.
function removeWavs(folder) {
    for (const file of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, file.name);
        if (file.isDirectory()) removeWavs(path);
        else if (file.isFile() && /\.wav$/i.test(file.name)) rmSync(path, { force: true });
    }
}

export function run(list, base = root) {
    validateManifest(list);
    const parent = join(base, 'runs', 'scenes');
    mkdirSync(parent, { recursive: true });
    const dir = mkdtempSync(join(parent, 'test-'));
    const totals = { hit: 0, review: 0, miss: 0, falseAlarm: 0, correctGerman: 0, correctMusic: 0,
        dialogAsMusic: 0, musicAsGerman: 0, noSpeech: 0, errors: 0, outsideWindowDrafts: 0, readingWarnings: 0,
        auditHolds: 0, pendingRows: 0 };
    const metrics = { whisper, batchSize: Number(process.env.JFS_BATCH_SIZE ?? 16),
        workerDigest: digest(readFileSync(join(base, 'subtitle-queue.mjs'))),
        audioModelDigest: existsSync(join(root,'tools','music','yamnet.onnx')) ?
            digest(readFileSync(join(root,'tools','music','yamnet.onnx'))) : null,
        translationModel: process.env.JFS_TRANSLATION_MODEL || 'qwen3.5:9b-q8_0',
        backend: process.env.JFS_LLAMA_PORT ? 'llama.cpp' : 'ollama', totals, scenes: [] };
    const save = () => {
        writeFileSync(join(dir, 'metrics.tmp'), JSON.stringify(metrics, null, 2));
        renameSync(join(dir, 'metrics.tmp'), join(dir, 'metrics.json'));
    };
    console.log(join(dir, 'metrics.json'));
    try {
        for (const name of ['models', 'media']) mkdirSync(join(dir, name));
        for (const name of ['subtitle-queue.mjs', 'Test-FilmSubtitles.ps1', join('models', whisper)]) {
            copyFileSync(join(base, name), join(dir, name));
        }
        cpSync(join(base, 'tools', 'whisper-vulkan'), join(dir, 'tools', 'whisper-vulkan'), { recursive: true });
        for (const [i, scene] of list.entries()) {
            const entry = { index: i + 1, start: scene.start, seconds: scene.seconds, stream: scene.stream };
            const start = performance.now();
            try {
                Object.assign(entry, analyze(dir, scene, i + 1, entry));
                totals.outsideWindowDrafts += entry.outsideWindowDrafts;
                totals.readingWarnings += entry.readingWarnings?.length ?? 0;
                totals.auditHolds += entry.auditHolds?.length ?? 0;
                totals.pendingRows += entry.pendingRows?.length ?? 0;
                for (const window of entry.windows) totals[window.result]++;
            } catch (error) {
                totals.errors++;
                entry.error = error.message;
            }
            entry.elapsedMs = Math.round(performance.now() - start);
            metrics.scenes.push(entry);
            save();
            console.log('Szene', i + 1, entry.error || entry.windows.map(w => w.result).join(', '));
        }
    } catch (error) {
        metrics.error = error.message;
        totals.errors++;
        save();
        throw error;
    } finally {
        const failures = [];
        try { removeWavs(dir); }
        catch (error) { failures.push(error.message); }
        for (const name of ['media', 'models', 'tools']) {
            try { rmSync(join(dir, name), { recursive: true, force: true, maxRetries: 5 }); }
            catch (error) { failures.push(error.message); }
        }
        if (failures.length) throw new Error('Bereinigung fehlgeschlagen: ' + failures.join(', '));
    }
    return metrics;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try {
        const args = process.argv.slice(2);
        const strict = args.includes('--strict');
        const paths = args.filter(a => a !== '--strict');
        if (paths.length !== 1 || args.length > 2) throw new Error('Aufruf: node tools/scene-test.mjs manifest.json [--strict]');
        const metrics = run(read(paths[0]));
        console.log(JSON.stringify(metrics.totals));
        process.exitCode = exitCode(metrics, strict);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
