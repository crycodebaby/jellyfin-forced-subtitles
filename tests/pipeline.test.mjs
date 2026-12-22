import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync,
    readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { audioEndMs, hasAudibleSamples } from '../subtitle-queue.mjs';

test('silent candidate windows reject dither and isolated clicks', () => {
    const pcm = Buffer.alloc(32000);
    assert.equal(hasAudibleSamples(pcm),false);
    for (let i=0;i<pcm.length;i+=2) pcm.writeInt16LE(-1,i);
    pcm.writeInt16LE(32000,0);
    assert.equal(hasAudibleSamples(pcm),false);
    for (let i=0;i<320;i+=2) pcm.writeInt16LE(-40,i);
    assert.ok(hasAudibleSamples(pcm));
});

test('schedule only cores covered by audio and preserve unknown or longer durations', () => {
    const end = (duration, start_time = '0') => audioEndMs({start_time:'0'}, {duration,start_time},6022916);
    assert.equal(Math.ceil(end('6013.471995') / 20000), 301);
    assert.equal(end('6013.471995','2'), 6015472);
    for (const value of ['N/A', undefined, '0', '-1', '6024']) assert.equal(end(value),6022916);
});
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const bin = process.env.JFS_FFMPEG_DIR || join(process.env.ProgramFiles || '', 'Jellyfin', 'Server');
const model = 'ggml-large-v3-turbo-q5_0.bin';
const sample = join(root, 'samples', 'jfk.wav');
const engine = join(root, 'tools', 'whisper-vulkan');
const required = [sample, join(engine, 'whisper-cli.exe'), join(root, 'models', model),
    join(bin, 'ffmpeg.exe'), join(bin, 'ffprobe.exe')];
const missing = required.find(file => !existsSync(file));

// Keep the GPU, FFmpeg and SRT validator real. Never send test audio or text to a running Ollama.
function fakeOllama() {
    let unlock;
    globalThis.fetch = async (url, options) => {
        if (url === 'http://127.0.0.1:11434/api/tags') {
            if (process.env.JFS_TEST_FAILURE === 'reader') {
                const { openSync, closeSync } = await import('node:fs');
                const reader = openSync('status.json', 'r');
                unlock = () => closeSync(reader);
            }
            return Response.json({ models: [{ name: process.env.JFS_TRANSLATION_MODEL }] });
        }
        if (url !== 'http://127.0.0.1:11434/api/chat') throw new Error('Unexpected request ' + url);
        if (unlock) {
            unlock();
            unlock = undefined;
            return new Response(null, { status: 503 });
        }
        if (process.env.JFS_TEST_FAILURE === '503') return new Response(null, { status: 503 });
        const cues = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
        const rows = cues.map(({ id, de }) => de ? {id, verdict:'ok'} : ({ id, status: 'foreign', de: 'Meine amerikanischen Mitbürger.' }));
        return Response.json({ message: { content: JSON.stringify({ rows }) } });
    };
}

test('real Vulkan audio → interrupted translation → cached retry → review without publication', {
    skip: process.platform !== 'win32' || (missing && 'Run Setup.ps1 and install FFmpeg first'),
}, t => {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-e2e-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    const movies = join(dir, 'Filme mit Leerzeichen');
    const film = join(movies, 'Testfilm.mkv');
    const queue = join(dir, 'runs', 'queue');
    const mock = join(dir, 'mock.mjs');
    mkdirSync(movies);
    mkdirSync(join(dir, 'models'));
    copyFileSync(join(root, 'models', model), join(dir, 'models', model));
    cpSync(engine, join(dir, 'tools', 'whisper-vulkan'), { recursive: true });
    for (const file of ['auto.mjs', 'subtitle-queue.mjs', 'Test-FilmSubtitles.ps1']) {
        copyFileSync(join(root, file), join(dir, file));
    }
    copyFileSync(join(root, 'doctor.mjs'), join(dir, 'doctor.mjs'));
    writeFileSync(mock, '(' + fakeOllama.toString() + ')();');
    const env = { ...process.env, JFS_MOVIES: movies, JFS_TRANSLATION_MODEL: 'test:local', JFS_LLAMA_PORT: '',
        JFS_FFMPEG_DIR: bin, JFS_PWSH: 'pwsh', NODE_OPTIONS: '--import=' + pathToFileURL(mock).href };
    const execute = (command, args, expected = 0, failure = '') => {
        const child = spawnSync(command, args, { cwd: dir, windowsHide: true, encoding: 'utf8',
            timeout: 120000, env: { ...env, JFS_TEST_FAILURE: failure } });
        assert.ifError(child.error);
        assert.equal(child.status, expected, child.stdout + child.stderr);
        return child.stdout + child.stderr;
    };
    const read = file => JSON.parse(readFileSync(file, 'utf8'));
    const status = () => read(join(dir, 'status.json'));
    const analyze = ['subtitle-queue.mjs', 'analyze', 'input.json', 'status.json'];
    const automatic = ['auto.mjs', 'run', movies];
    const preview = () => JSON.parse(execute(process.execPath, [...automatic, '--dry-run']));
    execute(join(bin, 'ffmpeg.exe'), ['-nostdin', '-v', 'error', '-n', '-f', 'lavfi', '-i',
        'color=black:size=64x64:rate=5', '-i', sample, '-shortest', '-c:v', 'ffv1', '-c:a', 'pcm_s16le', film]);
    const source = readFileSync(film);
    assert.equal(preview().total, 1);
    assert.equal(existsSync(queue), false, 'preview must not start any work');
    writeFileSync(join(dir, 'input.json'), JSON.stringify([{ path: film, skipExisting: true }]));

    assert.match(execute(process.execPath, analyze, 1, '503'), /503/);
    assert.equal(status().items[0].retryCount, 2);
    assert.equal(status().running, false);
    assert.equal(status().items[0].transcribed, true);
    const folders = readdirSync(queue).filter(f => existsSync(join(queue, f, 'film.json')));
    assert.equal(folders.length, 1);
    const folder = join(queue, folders[0]);
    const transcript = join(folder, 'Transkript.txt');
    assert.match(readFileSync(transcript, 'utf8'), /country/i);
    const groups = () => readdirSync(folder).filter(name => /^whisper-/.test(name));
    const before = groups();
    assert.equal(before.length, 1);
    assert.equal(read(join(folder, before[0], 'gruppe.json')).gpu, true);
    assert.equal(existsSync(join(folder, 'review.json')), false);
    assert.equal(existsSync(join(queue, 'queue.lock')), false);

    // The broken file sorts first. It must not block recovery of the next movie.
    writeFileSync(join(movies, 'Defekt.mkv'), 'not a media stream');
    writeFileSync(join(movies, 'Vorhanden.mkv'), 'must never be opened by the decoder');
    const prior = join(movies, 'Vorhanden.de.forced.srt');
    writeFileSync(prior, 'protected');
    execute(process.execPath, automatic, 1);
    assert.deepEqual(groups(), before, 'retry must reuse the successful GPU checkpoint');
    const result = JSON.parse(execute(process.execPath, ['auto.mjs', 'status']));
    assert.equal(result.completed, 1);
    assert.equal(result.failed, 1);
    assert.equal(result.skipped, 1);
    assert.equal(result.items[0].phase, 'Prüfung nötig');
    const recovered = result.items.find(item => item.path === film);
    assert.equal(recovered.phase, 'Zur Prüfung');
    assert.equal(recovered.folder, folder);
    rmSync(join(movies, 'Defekt.mkv'));
    assert.match(readFileSync(join(folder, 'Entwurf.de.forced.srt'), 'utf8'), /Mitbürger/);
    const review = join(folder, 'review.json');
    const reviewedAt = statSync(review).mtimeMs;
    // A cached result must survive a second outage without new model work.
    execute(process.execPath, analyze, 0, '503');
    assert.equal(statSync(review).mtimeMs, reviewedAt);
    assert.deepEqual(groups(), before);
    assert.equal(preview().completed, 1);
    writeFileSync(transcript, 'corrupted');
    assert.equal(preview().completed, 0, 'auto must distrust the ledger if an output has changed');
    execute(process.execPath, automatic, 0, '503');
    assert.match(readFileSync(transcript, 'utf8'), /country/i);
    assert.deepEqual(groups(), before, 'repair must preserve valid audio checkpoints');
    assert.equal(readFileSync(prior, 'utf8'), 'protected');
    assert.deepEqual(readdirSync(movies).sort(), ['Testfilm.mkv', 'Vorhanden.de.forced.srt', 'Vorhanden.mkv']);
    assert.deepEqual(readFileSync(film), source);
    const second = join(movies, 'Sperrtest.mkv');
    copyFileSync(film, second);
    writeFileSync(join(dir, 'input.json'), JSON.stringify([{ path: second, skipExisting: true }]));
    assert.match(execute(process.execPath, analyze, 0, 'reader'), /Status vorübergehend gesperrt/);
    const retry = status().items[0];
    assert.equal(retry.phase, 'Zur Prüfung');
    assert.equal(retry.retryCount, 1);
    assert.equal(retry.error, '');
    assert.equal(readdirSync(retry.folder).filter(name => /^whisper-/.test(name)).length, 1);
    assert.match(readFileSync(join(retry.folder, 'Entwurf.de.forced.srt'), 'utf8'), /Mitbürger/);
    assert.equal(existsSync(join(movies, 'Sperrtest.de.forced.srt')), false);
});
