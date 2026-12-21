import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';

const dir = mkdtempSync(join(tmpdir(), 'jfs-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const movies = join(dir, 'Filme Ä');
mkdirSync(movies);
for (const file of ['subtitle-queue.mjs','Test-FilmSubtitles.ps1','whisper-monitor.ps1','whisper-library.ps1']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(dir, file));
}
const env = { ...process.env, JFS_MOVIES: movies, JFS_PWSH: 'pwsh' };
function execute(bin, args, success = true) {
    const run = spawnSync(bin, args, { cwd: dir, env, encoding: 'utf8', timeout: 30000 });
    assert.ifError(run.error);
    assert.equal(run.status, success ? 0 : 1, run.stderr || run.stdout);
    return success ? run.stdout : run.stderr;
}
const cli = (args, ok) => execute(process.execPath, ['subtitle-queue.mjs', ...args], ok);
const film = join(movies, 'Demo.mkv');
writeFileSync(film, 'synthetic');

test('inventory ignores extras, trailers and unrelated files', () => {
    mkdirSync(join(movies, 'extras'));
    for (const name of ['extras/a.mp4','Demo-trailer.mp4','cover.jpg']) writeFileSync(join(movies,name), '');
    assert.deepEqual(JSON.parse(cli(['drives'])), [movies]);
    assert.deepEqual(JSON.parse(cli(['inventory', movies.slice(0,2)])), [{ path: film, skipExisting: true }]);
    assert.match(cli(['inventory','..'], false), /Laufwerk/);
});

test('stop before model startup preserves the queue and releases the lock', () => {
    const input = JSON.stringify([{ path: film }]);
    writeFileSync(join(dir,'input.json'), input);
    writeFileSync(join(dir,'status.json.stop'), '');
    cli(['analyze','input.json','status.json']);
    const state = JSON.parse(readFileSync(join(dir,'status.json')));
    assert.equal(state.stopped, true);
    assert.equal(state.running, false);
    assert.equal(readFileSync(join(dir,'input.json'),'utf8'), input);
    assert.equal(existsSync(join(dir,'runs/queue/queue.lock')), false);
});

test('monitor initializes against the synthetic folder', () => {
    execute('pwsh',['-NoProfile','-STA','-File','whisper-monitor.ps1','-LibrarySelfTest']);
});

const srt = '1\n00:00:00,000 --> 00:00:01,000\nGuten Tag!\n';
const target = join(movies, 'Demo.de.forced.srt');
const ready = join(dir, 'Freigabe.de.forced.srt');
function signReview(text) {
    writeFileSync(ready, text);
    writeFileSync(join(dir, 'Bearbeitet.de.forced.srt'), text);
    const digest = name => createHash('sha256').update(readFileSync(join(dir, name))).digest('hex');
    writeFileSync(join(dir, 'Redaktion.json'), JSON.stringify({
        version: 1, reviewedIds: [1], filmSha256: digest('film.json'), reviewSha256: digest('review.json'),
        finalBlockHashes: [digest('Freigabe.de.forced.srt')],
        editedSha256: digest('Bearbeitet.de.forced.srt'), approvedSha256: digest('Freigabe.de.forced.srt'),
    }));
}
test('publish requires review and refuses changed sidecars', () => {
    assert.match(cli(['publish',dir],false), /Analyse/);
    const {size,mtimeMs} = statSync(film);
    writeFileSync(join(dir,'film.json'), JSON.stringify({
        source: { path: film, size, mtimeMs, durationMs: 2000 }, originalSubtitleHash: null
    }));
    writeFileSync(join(dir,'review.json'), JSON.stringify([
        { start: 0, end: 1000, original: 'Hello!', de: 'Guten Tag!', status: 'foreign' },
    ]));
    signReview(srt);
    writeFileSync(target, 'protected');
    assert.match(cli(['publish',dir],false), /--replace/);
    assert.match(cli(['publish',dir,'--replace'],false), /Analyse/);
    assert.equal(readFileSync(target,'utf8'), 'protected');
    rmSync(target);
});

test('out-of-range cues never reach the film directory', () => {
    signReview(srt.replace('01,000','03,000'));
    assert.match(cli(['publish',dir],false), /Filmdauer/);
    assert.equal(existsSync(target), false);
});

test('FFmpeg validates a real SRT and repeated approval is idempotent', {
    skip: !existsSync(join(env.JFS_FFMPEG_DIR || join(env.ProgramFiles,'Jellyfin','Server'),'ffmpeg.exe'))
}, () => {
    signReview(srt);
    cli(['publish',dir]);
    assert.match(cli(['publish',dir]), /bereits/);
    assert.equal(readFileSync(target,'utf8'), srt);
    assert.equal(readFileSync(film,'utf8'), 'synthetic');
});
