// Explicit, synthetic-only integration check. Run from a dedicated Windows
// test checkout. No input paths from the command line, no real translator.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
    realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './scene-test.mjs';
import { evaluateV3 } from './scene-v3.mjs';
import { check, digest, receipt, sha256 } from './scene-evidence.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const hashFile = file => sha256(readFileSync(file));
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const save = (path, data) => writeFileSync(path, JSON.stringify(data), { flag: 'wx' });
function inside(base, path) {
    const file = resolve(base, path);
    check(file.startsWith(base + sep) && realpathSync.native(file) === file);
    return file;
}

function simulate() {
    globalThis.fetch = async (url, options) => {
        if (url === 'http://127.0.0.1:11434/api/tags') return Response.json({ models: [{ name: 'test:local' }] });
        if (url !== 'http://127.0.0.1:11434/api/chat') throw new Error('Nur Simulation.');
        const batch = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
        const rows = batch.map(({ id, de }) => de ? { id, verdict: 'ok' } :
            { id, status: 'foreign', de: 'Meine amerikanischen Mitbürger.' });
        return Response.json({ message: { content: JSON.stringify({ rows }) } });
    };
}

function controls(dir, ffmpeg, generated, holdout) {
    const list = [];
    function add(ms, args, windows) {
        const path = join(dir, 'control-' + (list.length + 1) + '.wav');
        check(!existsSync(path));
        generated.push(path);
        const result = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-n', ...args, '-t', String(ms / 1000),
            '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', path], { windowsHide: true, timeout: 30000 });
        check(result.status === 0);
        list.push({ path, seconds: ms / 1000, start: 0, stream: 0, windows });
    }
    const voice = join(root, 'samples', 'jfk.wav');
    for (const ms of [19999, 20000, 20001]) {
        add(ms, ['-i', voice, '-af', 'apad'], [[0, 11, 'foreign'], [11, ms / 1000, 'silence']]);
    }
    for (const seed of [1205, 1206]) {
        for (const seconds of [11, 40]) {
            add(seconds * 1000, ['-f', 'lavfi', '-i', 'anoisesrc=r=16000:c=pink:a=0.08:d=' + seconds + ':s=' + seed],
                [[0, seconds, 'noise']]);
        }
    }
    add(40000, ['-i', list[4].path, '-i', voice, '-filter_complex',
        '[1:a]adelay=15000:all=1[voice];[0:a][voice]amix=inputs=2:duration=first:normalize=0'],
        [[0, 15, 'noise'], [15, 26, 'foreignOverNoise'], [26, 40, 'noise']]);
    for (const { durationMs, seed, voiceAtMs, noiseAmplitude, voiceGain = 1, burstAtMs = null, burstGain, burstMs } of holdout) {
        check([durationMs, seed].every(Number.isSafeInteger) && durationMs >= 1000 && durationMs <= 43000 &&
            seed > 0 && noiseAmplitude >= 0 && noiseAmplitude <= 0.13);
        const seconds = durationMs / 1000;
        const args = ['-f', 'lavfi', '-i', 'anoisesrc=r=16000:c=pink:a=' + noiseAmplitude + ':d=' + seconds + ':s=' + seed];
        const filters = [], mix = ['[0:a]'];
        if (burstAtMs !== null) {
            check([burstAtMs,burstMs].every(Number.isSafeInteger) && burstAtMs >= 0 && burstMs > 0 &&
                burstAtMs + burstMs <= durationMs && burstGain > 0 && burstGain < 1);
            args.push('-f', 'lavfi', '-i', 'anoisesrc=r=16000:c=pink:a=' + burstGain + ':d=' + burstMs / 1000 + ':s=' + (seed+1));
            filters.push('[1:a]adelay=' + burstAtMs + ':all=1[burst]');
            mix.push('[burst]');
        }
        let windows = [[0, seconds, noiseAmplitude ? 'noise' : 'silence']];
        if (voiceAtMs !== null) {
            check(Number.isSafeInteger(voiceAtMs) && voiceAtMs >= 0 && voiceAtMs + 11000 <= durationMs);
            const at = voiceAtMs / 1000;
            check(voiceGain > 0 && voiceGain <= 1);
            args.push('-i', voice);
            filters.push('[' + mix.length + ':a]' + (voiceGain === 1 ? '' : 'volume=' + voiceGain + ',') +
                'adelay=' + voiceAtMs + ':all=1[voice]');
            mix.push('[voice]');
            windows = [[0, at, 'noise'], [at, at + 11, 'foreignOverNoise'], [at + 11, seconds, 'noise']].filter(w => w[0] < w[1]);
        }
        if (filters.length) args.push('-filter_complex', filters.join(';') + ';' + mix.join('') +
            'amix=inputs=' + mix.length + ':duration=first:normalize=0');
        add(durationMs, args, windows);
    }
    return list;
}

export async function withControls(dir, ffmpeg, evaluate, holdout = []) {
    const generated = [];
    try {
        return await evaluate(controls(dir, ffmpeg, generated, holdout));
    } finally {
        for (const path of generated) {
            if (lstatSync(path, { throwIfNoEntry: false })?.isFile()) unlinkSync(inside(dir, path));
        }
    }
}

function groupRecords(folder) {
    const groups = readdirSync(folder).filter(n => n.startsWith('whisper-'))
        .map(n => read(inside(folder, join(n, 'gruppe.json'))));
    check(groups.length && groups.every(g => g.gpu === true && !g.interrupted && g.exitCode === 0));
    return groups;
}

function matchesSource(film, runDir, entry, source) {
    return film.path === join(runDir, 'media', 'scene-' + entry.index + '.mp4') &&
        film.durationMs === source.durationMs && film.audioStreamIndex === 0;
}

// For no-speech results v2 has neither a review folder pointer nor a draft.
// Verify the exact source and every GPU checkpoint before accepting zero rows.
export function emptySnapshot(runDir, entry, source) {
    check(!entry.error && entry.lines === 0 && entry.windows.length > 0 &&
        entry.windows.every(w => w.result === 'noSpeech'));
    const queue = inside(runDir, 'runs/queue');
    const folders = readdirSync(queue).filter(name => /^[a-f0-9]{16}$/.test(name))
        .map(name => inside(queue, name))
        .filter(folder => {
            const film = read(inside(folder, 'film.json')).source;
            return matchesSource(film, runDir, entry, source);
        });
    check(folders.length === 1);
    const [folder] = folders;
    check(!existsSync(join(folder, 'review.json')) && !existsSync(join(folder, 'Entwurf.de.forced.srt')));
    const groups = groupRecords(folder);
    const completed = groups.filter(g => g.probe === false).flatMap(g => g.completed);
    for (let start = 0; start < source.durationMs; start += 20000) {
        const path = inside(folder, 'clip-' + start + '.json');
        const clip = read(path);
        check(completed.includes(start) && Array.isArray(clip.rows) && !clip.rows.length &&
            clip.digest === digest([path, []]));
    }
    return { rows: [], srt: '', annotations: [], groups: groups.length, probes: 0 };
}

function snapshot(runDir, entry, source) {
    if (!entry.folder) return emptySnapshot(runDir, entry, source);
    const folder = inside(runDir, entry.folder);
    const completion = read(inside(folder, 'completion.json'));
    check(completion.version === 22);
    const file = name => {
        const path = inside(folder, name);
        check(hashFile(path) === completion.files[name]);
        return path;
    };
    const film = read(file('film.json'));
    check(matchesSource(film.source, runDir, entry, source));
    const rows = read(file('review.json'));
    const name = 'Entwurf.de.forced.srt';
    const srt = existsSync(join(folder, name)) ? readFileSync(file(name), 'utf8') : '';
    check(Boolean(completion.files[name]) === Boolean(srt) && rows.length === entry.lines);
    const files = readdirSync(folder);
    const groups = groupRecords(folder);
    // Only the ordinary core decodes have the fixed two-second left context.
    // Repeated text or uncertain provenance must not invent a raw time.
    const annotations = [];
    for (const row of rows) {
        if (!row.run || row.languageRetry || row.coreStart == null || !existsSync(row.run)) continue;
        const raw = read(inside(folder, row.run));
        const offset = Math.max(0, row.coreStart - 2000);
        const candidates = raw.transcription.filter(r => r.text.trim() === row.original &&
            r.offsets.from + offset <= row.start && r.offsets.to + offset >= row.end);
        if (candidates.length !== 1) continue;
        const { from, to } = candidates[0].offsets;
        if (to + offset <= source.durationMs) annotations.push({ id: row.id, raw: { start: from + offset, end: to + offset } });
    }
    return { rows, srt, annotations, groups: groups.length,
        probes: files.filter(n => /^probe-\d+\.json$/.test(n)).length };
}

// Independent full-WAV observation, not the worker's context-clipped frames.
// Count frame centres within each speech interval. No decision uses this score.
async function observeActivity(cases, scenes, ffmpeg) {
    const ort = createRequire(join(root, 'tools/music/package.json'))('onnxruntime-node');
    const session = await ort.InferenceSession.create(join(root, 'tools/music/yamnet.onnx'), { intraOpNumThreads: 2 });
    try {
        for (const [i, scene] of scenes.entries()) {
            if (scene.status !== 'complete') continue;
            const pcm = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', cases[i].path,
                '-f', 'f32le', '-ar', '16000', '-ac', '1', 'pipe:1'], { windowsHide: true, timeout: 30000, maxBuffer: 4000000 });
            check(pcm.status === 0 && pcm.stdout.length === scene.durationMs * 64);
            const audio = new Float32Array(pcm.stdout.buffer, pcm.stdout.byteOffset, pcm.stdout.length / 4);
            const out = await session.run({ waveform: new ort.Tensor('float32', audio, [audio.length]) });
            const scores = Object.values(out).find(t => t.dims[1] === 521);
            check(scores);
            for (const row of scene.rows) {
                const activity = { frames: 0, speech: 0, music: 0 };
                for (let k = 0; k < scores.dims[0]; k++) {
                    const ms = k * 480 + 480;
                    if (ms < row.start || ms >= row.end) continue;
                    activity.frames++;
                    if (scores.data[k * 521] >= 0.42) activity.speech++;
                    if (scores.data[k * 521 + 132] >= 0.45) activity.music++;
                }
                if (!activity.frames) continue;
                const note = scene.annotations.find(a => a.id === row.id);
                if (note) note.activity = activity;
                else scene.annotations.push({ id: row.id, activity });
            }
        }
    } finally { await session.release(); }
}

async function main() {
    const studio = process.argv[2] === '--studio-vulkan-simulated';
    check(process.platform === 'win32' && process.argv.length === 3 && (studio || process.argv[2] === '--vulkan-simulated'));
    check(!/^e:/i.test(root) && realpathSync.native(root) === root);
    const ffmpeg = join(process.env.JFS_FFMPEG_DIR, 'ffmpeg.exe');
    const config = {
        ffmpeg: hashFile(ffmpeg), ffprobe: hashFile(join(dirname(ffmpeg), 'ffprobe.exe')),
        worker: hashFile(join(root, 'subtitle-queue.mjs')), cli: hashFile(join(root, 'tools/whisper-vulkan/whisper-cli.exe')),
        weights: hashFile(join(root, 'models/ggml-large-v3-turbo-q5_0.bin')), music: hashFile(join(root, 'tools/music/yamnet.onnx')),
        sample: hashFile(join(root, 'samples/jfk.wav')), batch: 16, simulation: sha256(simulate.toString()),
    };
    // Keep the historical check intact. Only the separate Studio trial uses
    // fb25a1d, with the two MED exports and otherwise byte-identical worker.
    const historical = '5ddef1708b455eda2c4bbbe5810eb542442edc18b7349b2ecc0054510ce64186';
    let holdout = [];
    if (studio) {
        check(config.worker === '7b9febfd9b26753d5b58089afa50f511e81c43f7a519191ebce461bed11dce79' &&
            sha256(readFileSync(join(root, 'subtitle-queue.mjs'), 'utf8')
                .replace('export { editorialApproval, assertSource };\n\n', '')) === historical);
        config.holdout = hashFile(join(root, 'tests/studio-holdout.mjs'));
        check(config.holdout === '20058bf1355edd02863b5c77eb3bff4c57d5e37f0bb58e918d2e7ef93b59a9e2');
        ({ holdout } = await import('../tests/studio-holdout.mjs'));
        config.levels = hashFile(join(root, 'tests/studio-levels.mjs'));
        check(config.levels === 'e64408cc2c18d9b79e552e8a70b476d5e0b27f36c02ef610a82b2dddd60c1dbd');
        config.transfer = hashFile(join(root, 'tests/studio-transfer.mjs'));
        check(config.transfer === 'cfacaa524630e67c3caea70674f880b9f8a5d3c95c0342e52a704d8d7e5a6bde');
        holdout = [...holdout, ...(await import('../tests/studio-levels.mjs')).levels,
            ...(await import('../tests/studio-transfer.mjs')).transfer];
    } else check(config.worker === historical);
    check(
        config.cli === '59824f37b87224ddf1075a1a54664614881c6d4c5e58762fb264f3be5d46d266' &&
        config.weights === '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2' &&
        config.music === '1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19' &&
        config.sample === '59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e');
    mkdirSync(join(root, 'runs'), { recursive: true });
    const base = inside(root, 'runs');
    if (existsSync(join(base, 'scenes'))) inside(base, 'scenes');
    const dir = mkdtempSync(join(base, 'controls-v3-'));
    const stub = join(dir, 'simulate.mjs');
    writeFileSync(stub, '(' + simulate.toString() + ')();', { flag: 'wx' });
    process.env.NODE_OPTIONS = '--import=' + pathToFileURL(stub).href;
    process.env.JFS_TRANSLATION_MODEL = 'test:local';
    process.env.JFS_BATCH_SIZE = String(config.batch);
    delete process.env.JFS_LLAMA_PORT;
    delete process.env.JFS_AUTO_PARENT_PID;
    await withControls(dir, ffmpeg, cases => collect(dir, base, config, cases, ffmpeg), holdout);
}

async function collect(dir, base, config, cases, ffmpeg) {
    const reference = { schema: 3, version: 1, origin: 'synthetic', scenes: cases.map((c, i) => ({
        id: i + 1, durationMs: Math.round(c.seconds * 1000), sourceHash: hashFile(c.path), stream: 0,
        windows: c.windows.map(([a, b, label], j) => ({ id: j + 1, start: Math.round(a * 1000), end: Math.round(b * 1000),
            ...label.startsWith('foreign') ? { kind: 'required', language: 'en' } : { kind: 'negative', category: label } })),
    })) };
    save(join(dir, 'reference.json'), reference);
    save(join(dir, 'configuration.json'), config);
    const common = { schema: 3, referenceHash: digest(reference), configurationHash: digest(config),
        asr: 'vulkan', translation: 'simulated' };
    const print = console.log;
    print('Versuch', relative(root, dir), 'Referenz', common.referenceHash);
    let metrics, runDir;
    try {
        // Keep v2's private paths and worker messages out of console output.
        console.log = value => {
            if (typeof value === 'string' && value.endsWith('metrics.json')) runDir = inside(base, dirname(value));
        };
        metrics = run(cases);
    } finally {
        console.log = print;
    }
    check(metrics.workerDigest === config.worker && metrics.audioModelDigest === config.music &&
        metrics.scenes.length === cases.length && metrics.translationModel === 'test:local');
    const inventory = { ...common, scenes: [] }, data = { ...common, scenes: [] };
    for (const [i, entry] of metrics.scenes.entries()) {
        const { windows, ...source } = reference.scenes[i];
        check(source.sourceHash === hashFile(cases[i].path) && entry.index === source.id &&
            entry.stream === source.stream && entry.start === 0 && entry.seconds === cases[i].seconds);
        if (entry.error) {
            data.scenes.push({ ...source, status: 'error' });
            continue;
        }
        const { rows, srt, annotations, groups, probes } = snapshot(runDir, entry, source);
        inventory.scenes.push(receipt(source, rows, srt));
        data.scenes.push({ ...source, status: 'complete', rows, srt, annotations });
        print('Szene', source.id, 'GPU-Gruppen', groups, 'Proben', probes,
            'bestätigt', rows.filter(r => r.speechConfirmed === true).length, 'v2', entry.windows.map(w => w.result));
    }
    save(join(dir, 'inventory.json'), inventory);
    await observeActivity(cases, data.scenes, ffmpeg);
    save(join(dir, 'run.json'), data);
    const pins = { referenceHash: common.referenceHash, runHash: digest(data), inventoryHash: digest(inventory) };
    const result = evaluateV3(...['reference', 'run', 'inventory'].map(n => readFileSync(join(dir, n + '.json'))), pins);
    save(join(dir, 'report.json'), result);
    print('SHA-256', pins);
    print('v3', result.totals);
    if (config.holdout) {
        const { compareStudio } = await import('./studio-comparison.mjs');
        const after = await compareStudio(dir, cases, data, result, pins);
        process.exitCode = after.exitCode;
    } else process.exitCode = result.exitCode;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    try { await main(); } catch {
        console.error('Kontrolllauf unvollständig. Aufruf, Umgebung und Belege prüfen.');
        process.exitCode = 1;
    }
}
