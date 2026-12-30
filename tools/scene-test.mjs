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
const expectedStatus = new Map([
    ['german', 'german'], ['foreign', 'foreign'], ['song', 'music'], ['instrumental', 'music'],
    ['speechOverMusic', 'foreign'], ['silence', 'silence'], ['noise', 'noise'],
    ['germanOverNoise', 'german'], ['foreignOverNoise', 'foreign'],
]);
const correct = new Map([
    ['foreign', 'hit'], ['german', 'correctGerman'], ['music', 'correctMusic'],
    ['silence', 'correctSilence'], ['noise', 'correctNoise'],
]);
const pending = new Set(['unclear', 'overlap']);
// Keep error precedence and counter names in sync. An empty window is never
// evidence that an acoustic category was positively identified.
const priority = ['falseAlarm', 'dialogAsMusic', 'dialogAsNonSpeech', 'musicAsGerman',
    'nonSpeechAsGerman', 'wrongSound', 'miss', 'review', ...correct.values()];
const accepted = new Set(correct.values());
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
                row[0] < last || row[0] >= row[1] || row[1] > seconds || !expectedStatus.has(row[2])) {
                throw new Error('Zeitfenster in Szene ' + (i + 1) + ' müssen aufsteigend, getrennt und im Ausschnitt liegen.');
            }
            last = row[1];
        }
    }
    return list;
}

function classify(target, status) {
    if (pending.has(status)) return 'review';
    if (status === target) return correct.get(status);
    if (status === 'foreign') return 'falseAlarm';
    if (status === 'german') {
        if (target === 'foreign') return 'miss';
        return target === 'music' ? 'musicAsGerman' : 'nonSpeechAsGerman';
    }
    if (target === 'foreign' || target === 'german') {
        return status === 'music' ? 'dialogAsMusic' : 'dialogAsNonSpeech';
    }
    return 'wrongSound';
}

// Require half of the shorter interval. A stray timestamp touching a boundary
// must not turn a missed line into a hit. This scores detection, not semantics.
export function scoreScene(windows, rows) {
    if (!Array.isArray(rows) || rows.some(c => !Number.isFinite(c?.start) || !Number.isFinite(c.end) ||
        c.start < 0 || c.end <= c.start || (!correct.has(c.status) && !pending.has(c.status)) ||
        (c.status === 'foreign' && (typeof c.de !== 'string' || !c.de.trim())) ||
        (['noise', 'silence'].includes(c.status) && c.de != null && (typeof c.de !== 'string' || c.de.trim())))) {
        throw new Error('Ungültige Prüfdaten.');
    }
    const matched = new Map();
    const covered = new Map();
    const results = windows.map(([from, to, expected], index) => {
        const target = expectedStatus.get(expected);
        if (!target) throw new Error('Unbekannte Referenzklasse.');
        const a = from * 1000, b = to * 1000;
        const cues = rows.filter(c => {
            const overlap = Math.min(b, c.end) - Math.max(a, c.start);
            // Manifest windows are disjoint. Include even sub-threshold portions
            // here so only time outside the entire reference counts as overhang.
            if (overlap > 0) covered.set(c, (covered.get(c) ?? 0) + overlap);
            return overlap >= Math.max(100, Math.min(b - a, c.end - c.start) / 2);
        });
        const cueResults = cues.map(c => {
            if (!matched.has(c)) matched.set(c, []);
            const windowNumbers = matched.get(c);
            windowNumbers.push(index + 1);
            return { id: c.id, status: c.status, result: classify(target, c.status), windowNumbers };
        });
        // A partial hit cannot hide another pending or missed line.
        const result = priority.find(name => cueResults.some(c => c.result === name)) ?? 'noSpeech';
        return { from, to, expected, result, cueIds: cues.map(c => c.id), cueResults };
    });
    const outsideWindowRows = rows.filter(c => !matched.has(c)).map(({ id, status, start, end }) =>
        ({ id, status, from: start / 1000, to: end / 1000 }));
    const multiWindowRows = Array.from(matched, ([cue, windowNumbers]) => ({ id: cue.id, windowNumbers }))
        .filter(row => row.windowNumbers.length > 1);
    const partialWindowRows = Array.from(matched.keys(), c => ({
        id: c.id, status: c.status, outsideMs: Math.round(c.end - c.start - covered.get(c)),
    })).filter(row => row.outsideMs > 0);
    const readingWarnings = rows.filter(c => c.status === 'foreign' &&
        (c.de.length > 20 * (c.end - c.start) / 1000 || c.de.length > 84 || !!c.reason)).map(c => c.id);
    const auditHolds = rows.filter(c=>c.audit && c.audit !== 'ok').map(c=>c.id);
    const pendingRows = rows.filter(c => pending.has(c.status)).map(c => c.id);
    return { windows: results, outsideWindowRows, multiWindowRows, partialWindowRows, readingWarnings, auditHolds, pendingRows,
        outsideWindowDrafts: outsideWindowRows.filter(c => c.status === 'foreign').length };
}

export function score(windows, rows) {
    return scoreScene(windows, rows).windows;
}

export function exitCode(metrics, strict) {
    if (metrics.totals.errors) return 1;
    if (!strict) return 0;
    return metrics.scenes.some(s => s.outsideWindowDrafts || s.multiWindowRows.length || s.readingWarnings?.length ||
        s.pendingRows?.length || s.auditHolds?.length ||
        s.windows.some(w => !accepted.has(w.result) || w.cueResults.some(c => !accepted.has(c.result)))) ? 2 : 0;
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
    if (!report) throw new Error(child.stderr.slice(-500) || 'Statusbericht fehlt.');
    if (child.status !== 0 && child.status !== 1) throw new Error('Analyseprozess abgebrochen, Exit ' + child.status);
    const item = report.items?.[0];
    // The single-item worker reports an empty transcription as an open job.
    // A stopped process or a separate technical error is not an empty result.
    const openJob = report.error?.startsWith('1 Auftrag/Aufträge offen.');
    const emptyJob = (child.status === 0 && !report.error) || (child.status === 1 && openJob);
    if (emptyJob && report.running === false && !report.stopped && item?.path === clip &&
        item.error?.startsWith('Keine Sprache erkannt.')) {
        entry.lines = 0;
        return scoreScene(scene.windows, []);
    }
    if (child.status !== 0 || report.running !== false || report.stopped || report.error || item?.path !== clip ||
        item.error || item.percent !== 100 || !item.folder || dirname(item.folder) !== join(dir, 'runs', 'queue')) {
        throw new Error(report.stopped ? 'Analyse abgebrochen.' :
            (!openJob && report.error) || item?.error || report.error || child.stderr.slice(-500) || 'Analyse unvollständig.');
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
    const totals = { ...Object.fromEntries(priority.map(name => [name, 0])), noSpeech: 0, errors: 0,
        outsideWindowDrafts: 0, readingWarnings: 0, auditHolds: 0, pendingRows: 0 };
    const byReference = {};
    const metrics = { scoringVersion: 2, byReference, whisper, batchSize: Number(process.env.JFS_BATCH_SIZE ?? 16),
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
            } catch (error) {
                totals.errors++;
                entry.error = error.message;
            }
            // Count failed reference windows separately from successful empty ones.
            for (const [j, [,, label]] of scene.windows.entries()) {
                const counts = byReference[label] ??= {};
                const result = entry.windows?.[j].result ?? 'failed';
                counts[result] = (counts[result] ?? 0) + 1;
                if (result !== 'failed') totals[result]++;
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
