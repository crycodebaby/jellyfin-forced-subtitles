import { test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exitCode, run, score, scoreScene, validateManifest } from '../tools/scene-test.mjs';
import { applyAudit, assembleReview, inspect, makeDraft } from '../subtitle-queue.mjs';

const scene = { path: 'D:/Synthetic/Test film.mkv', start: 5.5, seconds: 10, stream: 2,
    windows: [[0, 1, 'german'], [1, 2.5, 'foreign']] };

function cue(status, id = 1, start = 0, end = 1000) {
    return { id, start, end, status, de: status === 'foreign' ? 'Gut.' : '' };
}

function checkCodes(scored, strictCode) {
    const metrics = { totals: { errors: 0 }, scenes: [scored] };
    assert.equal(exitCode(metrics, false), 0);
    assert.equal(exitCode(metrics, true), strictCode);
    metrics.totals.errors = 1;
    for (const strict of [false, true]) assert.equal(exitCode(metrics, strict), 1);
}

test('audio selection uses absolute stream indices and exposes the automatic fallback on ambiguous metadata', t => {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'scene-tracks-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, 'synthetic.mkv');
    writeFileSync(file, 'stub');
    const audio = (index, language, title, disposition) =>
        ({ index, codec_type: 'audio', tags: { language, title }, disposition });
    const streams = [{ index: 0, codec_type: 'video' }, audio(1, 'eng', '', { default: 1 }),
        { index: 2, codec_type: 'subtitle' }, audio(3, 'deu', 'Kommentar'),
        audio(4, 'ger', '', { visual_impaired: 1 }), audio(5, 'deu', 'Hauptton')];
    const stub = t.mock.method(childProcess, 'spawnSync', (command, args) => {
        assert.ok(command.endsWith('ffprobe.exe'));
        assert.equal(args.at(-1), file);
        return { status: 0, stdout: JSON.stringify({ format: { duration: '10' }, streams }) };
    });
    syncBuiltinESMExports();
    t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
    for (const auto of [true, false]) assert.equal(inspect(file, undefined, auto).audioStreamIndex, 5);
    streams.push(audio(6, 'de'));
    assert.throws(() => inspect(file, undefined, false), /audioStreamIndex/);
    assert.equal(inspect(file, 6, false).audioStreamIndex, 6);
    assert.throws(() => inspect(file, 2, false), /audioStreamIndex/);
    streams.splice(5, 2, audio(5, 'und'), audio(6));
    assert.throws(() => inspect(file, undefined, false), /audioStreamIndex/);
    // Characterize the risk: metadata alone cannot certify the language heard.
    assert.equal(inspect(file, undefined, true).audioStreamIndex, 1);
    assert.equal(inspect(file, 5, true).audioStreamIndex, 5);
});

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

test('all reference classes distinguish no row, explicit evidence, review and wrong decisions', () => {
    const statuses = ['foreign', 'german', 'music', 'noise', 'silence'];
    const german = ['falseAlarm', 'correctGerman', 'dialogAsMusic', 'dialogAsNonSpeech', 'dialogAsNonSpeech'];
    const foreign = ['hit', 'miss', 'dialogAsMusic', 'dialogAsNonSpeech', 'dialogAsNonSpeech'];
    const music = ['falseAlarm', 'musicAsGerman', 'correctMusic', 'wrongSound', 'wrongSound'];
    const cases = {
        german, foreign, song: music, instrumental: music, speechOverMusic: foreign,
        germanOverNoise: german, foreignOverNoise: foreign,
        silence: ['falseAlarm', 'nonSpeechAsGerman', 'wrongSound', 'wrongSound', 'correctSilence'],
        noise: ['falseAlarm', 'nonSpeechAsGerman', 'wrongSound', 'correctNoise', 'wrongSound'],
    };
    for (const [label, expected] of Object.entries(cases)) {
        const windows = [[0, 1, label]];
        validateManifest([{ ...scene, windows }]);
        const empty = scoreScene(windows, []);
        assert.equal(empty.windows[0].result, 'noSpeech', label);
        assert.deepEqual(empty.windows[0].cueResults, []);
        checkCodes(empty, 2);
        for (const [i, status] of [...statuses, 'unclear', 'overlap'].entries()) {
            const result = expected[i] ?? 'review';
            const scored = scoreScene(windows, [cue(status)]);
            assert.equal(scored.windows[0].result, result, label + ' / ' + status);
            assert.equal(scored.windows[0].cueResults[0].result, result);
            checkCodes(scored, ['hit', 'correctGerman', 'correctMusic', 'correctSilence', 'correctNoise'].includes(result) ? 0 : 2);
        }
    }
    for (const status of ['silence', 'noise']) {
        assert.throws(() => scoreScene([[0, 1, status]], [{ ...cue(status), de: 'Text' }]), /Prüfdaten/);
    }
    assert.throws(() => validateManifest([{ ...scene, windows: [[0, 1, 'speechOverNoise']] }]));
});

test('a non-linguistic language hint or stage direction remains a review, even without draft text', () => {
    for (const original of ['[Lärm]', '[Stille]', 'Applaus', '...']) {
        const row = assembleReview({ id: 1, start: 0, end: 1000, original },
            { status: 'unclear', sourceLanguage: 'zxx', de: '' });
        assert.equal(row.status, 'unclear');
        const result = scoreScene([[0, 1, 'noise']], [row]);
        assert.equal(result.windows[0].result, 'review');
        assert.deepEqual(result.pendingRows, [1]);
        checkCodes(result, 2);
    }
});

test('a correct companion row cannot hide false dialogue, a missed interjection or a pending review', () => {
    for (const [label, good, other, expected] of [
        ['noise', 'noise', 'german', 'nonSpeechAsGerman'],
        ['silence', 'silence', 'foreign', 'falseAlarm'],
        ['noise', 'noise', 'foreign', 'falseAlarm'],
        ['germanOverNoise', 'german', 'foreign', 'falseAlarm'],
        ['foreignOverNoise', 'foreign', 'german', 'miss'],
        ['foreignOverNoise', 'foreign', 'music', 'dialogAsMusic'],
        ['foreignOverNoise', 'foreign', 'unclear', 'review'],
        ['noise', 'noise', 'overlap', 'review'],
    ]) {
        const rows = [cue(good), cue(other, 2)];
        for (const order of [rows, [...rows].reverse()]) {
            const result = scoreScene([[0, 1, label]], order);
            assert.equal(result.windows[0].result, expected, label);
            assert.equal(result.windows[0].cueResults.length, 2);
            checkCodes(result, 2);
        }
    }
});

test('one draft across speech and noise is scored twice, other rows outside the reference remain visible', () => {
    const result = scoreScene([[0, 1, 'foreignOverNoise'], [1, 2, 'noise']], [
        cue('foreign', 1, 500, 1500), cue('foreign', 2, 2000, 3000),
        cue('noise', 3, 3000, 4000), cue('unclear', 4, 4000, 5000),
    ]);
    assert.deepEqual(result.windows.map(w => w.result), ['hit', 'falseAlarm']);
    assert.deepEqual(result.windows.map(w => w.cueResults[0].windowNumbers), [[1, 2], [1, 2]]);
    assert.deepEqual(result.multiWindowRows, [{ id: 1, windowNumbers: [1, 2] }]);
    assert.deepEqual(result.outsideWindowRows.map(r => r.id), [2, 3, 4]);
    assert.equal(result.outsideWindowDrafts, 1);
    assert.deepEqual(result.pendingRows, [4]);
    checkCodes(result, 2);
    const outside = scoreScene([[0, 1, 'noise']], [cue('noise'), cue('foreign', 2, 1000, 2000)]);
    checkCodes(outside, 2);
});

test('a negative audit alone blocks strict mode, while the worker also holds the actual line', () => {
    const windows = [[0, 1, 'foreign']];
    const row = { ...cue('foreign'), original: 'Good.' };
    checkCodes(scoreScene(windows, [{ ...row, audit: 'ok' }]), 0);
    const isolated = scoreScene(windows, [{ ...row, audit: 'idiom' }]);
    assert.equal(isolated.windows[0].result, 'hit');
    assert.deepEqual(isolated.auditHolds, [1]);
    assert.deepEqual(isolated.pendingRows, []);
    assert.deepEqual(isolated.readingWarnings, []);
    checkCodes(isolated, 2);
    applyAudit(row, 'idiom');
    assert.deepEqual(makeDraft([row], 1000), []);
    const actual = scoreScene(windows, [row]);
    assert.deepEqual(actual.auditHolds, [1]);
    assert.deepEqual(actual.pendingRows, [1]);
    assert.equal(actual.windows[0].result, 'review');
    checkCodes(actual, 2);
});

test('overhang counts only time outside the union of reference windows, including interior gaps', () => {
    const result = scoreScene([[0, 1, 'foreign'], [1.5, 2, 'foreign']], [
        cue('foreign', 1, 0, 3000), cue('foreign', 2, 0, 1550), cue('foreign', 3, 0, 1000),
        cue('foreign', 4, 1150, 1400),
    ]);
    assert.deepEqual(result.partialWindowRows, [
        { id: 1, status: 'foreign', outsideMs: 1500 }, { id: 2, status: 'foreign', outsideMs: 500 },
    ]);
    assert.deepEqual(result.multiWindowRows, [{ id: 1, windowNumbers: [1, 2] }]);
    assert.deepEqual(result.outsideWindowRows.map(r => r.id), [4]);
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

test('scene runs separate empty results from technical failures and clean temporary copies', {
    skip: process.platform !== 'win32',
}, t => {
    const base = mkdtempSync(join(realpathSync.native(tmpdir()), 'scene test '));
    t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
    mkdirSync(join(base, 'models'));
    mkdirSync(join(base, 'tools', 'whisper-vulkan'), { recursive: true });
    for (const file of ['subtitle-queue.mjs', 'Test-FilmSubtitles.ps1', 'models/ggml-large-v3-turbo-q5_0.bin',
        'tools/whisper-vulkan/whisper-cli.exe', 'film.mkv']) writeFileSync(join(base, file), 'synthetic');
    const open = '1 Auftrag/Aufträge offen.';
    const emptyReports = [
        { status: 1, error: open },
        { status: 1, error: open, stopped: true },
        { status: 1, error: 'Technical error' },
        { status: 9, error: open },
        { status: 1, missing: true },
        { status: 0, error: '' },
    ];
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
            assert.equal(path, join(cwd, 'media', 'scene-' + attempts + '.mp4'));
            const empty = emptyReports[attempts - 3]; // After failed extraction and mixed results.
            if (empty) {
                if (!empty.missing) writeFileSync(join(cwd, args[3]), JSON.stringify({
                    running: false, stopped: !!empty.stopped, error: empty.error,
                    items: [{ path, error: 'Keine Sprache erkannt. Tonspur und Film bitte prüfen.' }],
                }));
                return { ...ok, status: empty.status };
            }
            const folder = join(cwd, 'runs', 'queue', 'test');
            mkdirSync(folder, { recursive: true });
            writeFileSync(join(folder, 'leftover.wav'), 'orphaned');
            writeFileSync(join(folder, 'review.json'), JSON.stringify([
                { id: 1, start: 0, end: 1000, status: 'german' },
                { id: 2, start: 1000, end: 2500, status: 'foreign', de: 'Guten Tag.' },
                cue('silence', 3, 2500, 3000), cue('noise', 4, 3000, 4000),
                cue('german', 5, 4000, 5000), cue('foreign', 6, 5000, 6000),
                cue('foreign', 7, 6000, 7000), cue('noise', 8, 6000, 7000),
            ]));
            writeFileSync(join(cwd, args[3]), JSON.stringify({ running: false, items: [{ path, folder, percent: 100 }] }));
        }
        return ok;
    });
    syncBuiltinESMExports();
    t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
    const sample = { ...scene, path: join(base, 'film.mkv') };
    const mixed = { ...sample, windows: [...sample.windows, [2.5, 3, 'silence'], [3, 4, 'noise'],
        [4, 5, 'germanOverNoise'], [5, 6, 'foreignOverNoise'], [6, 7, 'noise']] };
    const quiet = { ...sample, windows: [[0, 5, 'silence'], [5, 10, 'noise']] };
    const report = run([sample, mixed, ...emptyReports.map(() => quiet)], base);
    assert.equal(report.scoringVersion, 2);
    assert.equal(report.totals.errors, 5);
    assert.equal(report.totals.correctGerman, 2);
    assert.equal(report.totals.hit, 2);
    assert.equal(report.totals.correctSilence, 1);
    assert.equal(report.totals.correctNoise, 1);
    assert.equal(report.totals.falseAlarm, 1);
    assert.equal(report.totals.noSpeech, 4);
    assert.deepEqual(report.byReference, {
        german: { failed: 1, correctGerman: 1 }, foreign: { failed: 1, hit: 1 },
        germanOverNoise: { correctGerman: 1 }, foreignOverNoise: { hit: 1 },
        silence: { correctSilence: 1, noSpeech: 2, failed: 4 },
        noise: { correctNoise: 1, falseAlarm: 1, noSpeech: 2, failed: 4 },
    });
    assert.equal(report.scenes[2].lines, 0);
    assert.match(report.scenes[3].error, /abgebrochen/);
    assert.equal(report.scenes[4].error, 'Technical error');
    assert.match(report.scenes[5].error, /Exit 9/);
    assert.match(report.scenes[6].error, /Statusbericht fehlt/);
    assert.equal(report.scenes[7].lines, 0);
    for (const strict of [false, true]) assert.equal(exitCode(report, strict), 1);
    assert.match(report.workerDigest, /^[a-f0-9]{64}$/);
    assert.match(report.scenes[1].reviewDigest, /^[a-f0-9]{64}$/);
    assert.equal(report.scenes[1].lines, 8);
    assert.equal(report.scenes[1].outsideWindowDrafts, 0);
    const parent = join(base, 'runs', 'scenes');
    const dir = join(parent, readdirSync(parent)[0]);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'metrics.json'))), report);
    assert.equal(existsSync(join(dir, 'runs', 'queue', 'test', 'leftover.wav')), false);
    for (const name of ['models', 'tools', 'media']) assert.equal(existsSync(join(dir, name)), false);
    assert.equal(readFileSync(sample.path, 'utf8'), 'synthetic');
    assert.equal(existsSync(join(base, 'film.de.forced.srt')), false);
});
