import { test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exitCode, run, score, scoreScene, validateManifest } from '../tools/scene-test.mjs';

const scene = { path: 'D:/Synthetic/Test film.mkv', start: 5.5, seconds: 10, stream: 2,
    windows: [[0, 1, 'german'], [1, 2.5, 'foreign']] };

test('scene manifest rejects unsafe paths, invalid streams and conflicting windows', () => {
    assert.deepEqual(validateManifest([scene]), [scene]);
    for (const patch of [{ path: 'test.mkv' }, { path: 'E:/blocked.mkv' }, { path: '//server/share/x.mkv' },
        { path: 'D:/film.mkv:ads' }, { stream: -1 }, { stream: 0.1 }, { start: NaN }, { seconds: Infinity },
        { windows: [] }, { windows: [[0, 11, 'foreign']] }, { windows: [[0, 2, 'german'], [1, 4, 'foreign']] },
        { windows: [[1, 1, 'foreign']] }, { windows: [[0, 1, 'unknown']] }]) {
        assert.throws(() => validateManifest([{ ...scene, ...patch }]));
    }
});

test('scene scoring separates genuine hits, errors, review and absent speech at boundaries', () => {
    const windows = ['foreign', 'foreign', 'foreign', 'german', 'german', 'foreign', 'german']
        .map((label, i) => [i, i + 1, label]);
    const rows = ['foreign', 'overlap', 'german', 'foreign', 'german'].map((status, i) =>
        ({ id: i + 1, status, start: 1000 * i, end: 1000 * i + 1050, de: status === 'foreign' ? 'Übersetzung' : '' }));
    rows.push({ id: 6, status: 'unclear', start: 6010, end: 6190 });
    const results = score(windows, rows);
    assert.deepEqual(results.map(r => r.result), ['hit', 'review', 'miss', 'falseAlarm', 'correctGerman', 'noSpeech', 'review']);
    assert.deepEqual(results[1].cueIds, [2]);
    assert.throws(() => score(windows, [{ ...rows[0], de: '  ' }]));
    assert.throws(() => score(windows, [{ ...rows[0], start: -1 }]));
    assert.throws(() => score(windows, [{ ...rows[0], status: 'invalid' }]));
});

test('songs, instrumental music and speech over music have distinct outcomes', () => {
    const windows = ['song', 'instrumental', 'speechOverMusic', 'song', 'instrumental', 'speechOverMusic',
        'foreign', 'german', 'instrumental', 'song'].map((label, i) => [i, i + 1, label]);
    validateManifest([{ ...scene, windows }]);
    const rows = ['music', 'music', 'foreign', 'foreign', 'german', 'music', 'music', 'music', 'unclear']
        .map((status, i) => ({ id: i + 1, start: i * 1000, end: i * 1000 + 500, status,
            de: status === 'foreign' ? 'Hallo!' : '' }));
    assert.deepEqual(score(windows, rows).map(r => r.result), ['correctMusic', 'correctMusic', 'hit',
        'falseAlarm', 'musicAsGerman', 'dialogAsMusic', 'dialogAsMusic', 'dialogAsMusic', 'review', 'noSpeech']);
    const good = scoreScene(windows.slice(0, 3), rows.slice(0, 3));
    assert.equal(exitCode({ totals: {}, scenes: [good] }, true), 0);
    const rushed = scoreScene(windows.slice(0, 3), [...rows.slice(0, 2), {...rows[2], de: 'Viel zu schnell gelesen.'}]);
    assert.deepEqual(rushed.readingWarnings, [3]);
    assert.equal(exitCode({ totals: {}, scenes: [rushed] }, true), 2);
    const mixed = scoreScene(windows.slice(0, 3), [...rows.slice(0, 3), { id: 8, start: 2510, end: 2900, status: 'unclear' }]);
    assert.equal(mixed.windows.at(-1).result, 'review');
    assert.deepEqual(mixed.pendingRows, [8]);
    assert.equal(mixed.windows.at(-1).cueResults.at(-1).result, 'review');
    assert.equal(exitCode({ totals: {}, scenes: [mixed] }, true), 2);
});

test('pending semantic reviews outside reference windows also fail strict scoring', () => {
    const scored = scoreScene([[0,1,'foreign']], [
        {id:1,start:0,end:1000,status:'foreign',de:'Gut.'},
        {id:2,start:1200,end:2000,status:'unclear',audit:'idiom'}
    ]);
    assert.deepEqual(scored.auditHolds,[2]);
    assert.deepEqual(scored.pendingRows,[2]);
    assert.equal(exitCode({totals:{},scenes:[scored]},true),2);
});

test('strict mode exposes every unmatched proposal, ambiguous match and millisecond sliver', () => {
    const result = scoreScene([[0, 1, 'foreign'], [1, 2, 'foreign']], [
        { id: 1, status: 'foreign', de: 'Ja', start: 0, end: 2000 },
        { id: 2, status: 'foreign', de: 'A', start: 250, end: 251 },
        { id: 3, status: 'foreign', de: 'B', start: 1999, end: 2700 },
        { id: 4, status: 'music', start: 3000, end: 3700 },
    ]);
    assert.deepEqual(result.multiWindowRows, [{ id: 1, windowNumbers: [1, 2] }]);
    assert.deepEqual(result.outsideWindowRows.map(r => r.id), [2, 3, 4]);
    assert.equal(result.outsideWindowDrafts, 2);
    const metrics = { totals: { errors: 0 }, scenes: [result] };
    assert.equal(exitCode(metrics, false), 0);
    assert.equal(exitCode(metrics, true), 2);
    metrics.totals.errors = 1;
    assert.equal(exitCode(metrics, true), 1);
});

test('scene isolation cleans temporary copies and keeps evidence after a failed extraction', {
    skip: process.platform !== 'win32',
}, t => {
    const base = mkdtempSync(join(realpathSync.native(tmpdir()), 'scene test '));
    t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
    mkdirSync(join(base, 'models'));
    mkdirSync(join(base, 'tools', 'whisper-vulkan'), { recursive: true });
    for (const file of ['subtitle-queue.mjs', 'Test-FilmSubtitles.ps1', 'models/ggml-large-v3-turbo-q5_0.bin',
        'tools/whisper-vulkan/whisper-cli.exe', 'film.mkv']) writeFileSync(join(base, file), 'synthetic');
    let attempts = 0;
    const stub = t.mock.method(childProcess, 'spawnSync', (command, args, { cwd }) => {
        const ok = { status: 0, stdout: '', stderr: '' };
        if (command.endsWith('ffmpeg.exe')) {
            assert.equal(args[args.indexOf('-map') + 1], '0:2');
            assert.equal(args[args.indexOf('-c:a') + 1], 'alac');
            assert.equal(args[args.indexOf('-ar') + 1], '16000');
            assert.equal(args[args.indexOf('-ac') + 1], '1');
            writeFileSync(args.at(-1), 'fake clip');
            if (!attempts++) return { ...ok, status: 1, stderr: 'broken' };
        } else if (command.endsWith('ffprobe.exe')) {
            ok.stdout = JSON.stringify({ streams: [{ codec_name: 'alac', channels: 1, sample_rate: '16000', duration: '10' }] });
        } else {
            assert.equal(command, process.execPath);
            assert.deepEqual(args.slice(0, 2), ['subtitle-queue.mjs', 'analyze']);
            const [{ path }] = JSON.parse(readFileSync(join(cwd, args[2])));
            assert.equal(path, join(cwd, 'media', 'scene-2.mp4'));
            const folder = join(cwd, 'runs', 'queue', 'test');
            mkdirSync(folder, { recursive: true });
            writeFileSync(join(folder, 'leftover.wav'), 'orphaned');
            writeFileSync(join(folder, 'review.json'), JSON.stringify([
                { id: 1, start: 0, end: 1000, status: 'german' },
                { id: 2, start: 1000, end: 2500, status: 'foreign', de: 'Guten Tag.' },
            ]));
            writeFileSync(join(cwd, args[3]), JSON.stringify({ running: false, items: [{ path, folder, percent: 100 }] }));
        }
        return ok;
    });
    syncBuiltinESMExports();
    t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
    const sample = { ...scene, path: join(base, 'film.mkv') };
    const report = run([sample, sample], base);
    assert.equal(report.totals.errors, 1);
    assert.equal(report.totals.correctGerman, 1);
    assert.equal(report.totals.hit, 1);
    assert.match(report.workerDigest, /^[a-f0-9]{64}$/);
    assert.match(report.scenes[1].reviewDigest, /^[a-f0-9]{64}$/);
    assert.equal(report.scenes[1].lines, 2);
    assert.equal(report.scenes[1].outsideWindowDrafts, 0);
    const parent = join(base, 'runs', 'scenes');
    const dir = join(parent, readdirSync(parent)[0]);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'metrics.json'))), report);
    assert.equal(existsSync(join(dir, 'runs', 'queue', 'test', 'leftover.wav')), false);
    for (const name of ['models', 'tools', 'media']) assert.equal(existsSync(join(dir, name)), false);
    assert.equal(readFileSync(sample.path, 'utf8'), 'synthetic');
    assert.equal(existsSync(join(base, 'film.de.forced.srt')), false);
});
