import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { writeFileSync, mkdirSync, mkdtempSync, rmSync, realpathSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreScene, exitCode } from '../tools/scene-test.mjs';
import { evaluateV3 } from '../tools/scene-v3.mjs';
import { digest, receipt, sha256 } from '../tools/scene-evidence.mjs';
import { emptySnapshot, withControls } from '../tools/scene-controls.mjs';

const required = (start, end, id = 1, language = 'fr') => ({ id, start, end, kind: 'required', language });
const negative = (start, end, id = 2) => ({ id, start, end, kind: 'negative' });
const cue = (start, end, id = 1, patch = {}) => ({ id, start, end, original: 'Oui', de: 'Ja',
    language: 'fr', status: 'foreign', audit: 'ok', ...patch });

function stamp(ms) {
    return new Date(ms).toISOString().slice(11, 23).replace('.', ',');
}
function draft(rows) {
    return rows.filter(r => r.status === 'foreign').map((r, i) =>
        [i + 1, stamp(r.start) + ' --> ' + stamp(r.end), r.de].join('\n')).join('\n\n');
}

function fixture(windows = [required(0, 1000)], rows = [cue(0, 1000)], { srt = draft(rows), groups } = {}) {
    const source = { id: 1, durationMs: windows.at(-1).end, sourceHash: sha256('control'), stream: 3 };
    const reference = { schema: 3, version: 7, origin: 'synthetic', scenes: [{ ...source, windows }] };
    const common = { schema: 3, referenceHash: sha256(JSON.stringify(reference)), configurationHash: sha256('test'),
        asr: 'simulated', translation: 'simulated' };
    const run = { ...common, scenes: [{ ...source, status: 'complete', rows, srt, groups }] };
    const inventory = { ...common, scenes: [receipt(source, rows, srt)] };
    return { reference, run, inventory };
}
function frozen({ reference, run, inventory }) {
    const bytes = [reference, run, inventory].map(x => Buffer.from(JSON.stringify(x)));
    const [referenceHash, runHash, inventoryHash] = bytes.map(sha256);
    return [...bytes, { referenceHash, runHash, inventoryHash }];
}
const evaluate = data => evaluateV3(...frozen(data));
const grade = (...args) => evaluate(fixture(...args));
const first = report => report.scenes[0].utterances[0];

test('the frozen v2 counterexamples stay reproducible while technical v3 rejects all three', () => {
    for (const [end, rows, field, value] of [
        [1000, [cue(0, 1000)], 'coveredMs', 1000],
        [1000, [cue(0, 10000)], 'overhangMs', 9000],
        [10000, [cue(0, 1000)], 'missedMs', 9000],
        [1000, [cue(0, 1000), cue(0, 1000, 2)], 'duplicates', 1],
    ]) {
        const old = scoreScene([[0, end / 1000, 'foreign']], rows);
        assert.equal(exitCode({ totals: {}, scenes: [old] }, true), 0);
        const windows = [required(0, end)];
        if (rows[0].end > end) windows.push(negative(end, rows[0].end));
        const report = grade(windows, rows);
        assert.equal(report.exitCode, field === 'coveredMs' ? 0 : 2);
        assert.equal(report.totals.required, 1);
        assert.equal(report.scoringVersion, 3);
        assert.equal(report.referenceVersion, 7);
        if (field === 'duplicates') {
            assert.equal(report.totals.extras, 1);
            assert.equal(report.totals.duplicates, value);
            assert.equal(report.totals.duplicateMs, 1000);
            assert.equal(first(report).outcome, 'ambiguous');
        } else assert.equal(first(report)[field], value);
    }
});

test('confirmed speech is not proof of correct timing or an invented utterance in the leading noise', () => {
    const report = grade([negative(0, 15000, 1), required(15000, 26000, 2), negative(26000, 40000, 3)], [
        cue(0, 22000, 1, { speechConfirmed: true }),
        cue(18000, 23000, 2, { status: 'overlap' }), cue(23000, 26000, 3),
    ]);
    assert.equal(report.exitCode, 2);
    assert.equal(report.totals.falseAlarms, 0);
    assert.equal(report.totals.negativeIntrusions, 1);
    assert.equal(report.totals.pending, 1);
    assert.equal(report.totals.extras, 1);
    const row = first(report);
    assert.equal(row.timing.speechStartDeltaMs, -15000);
    assert.equal(row.overhangMs, 15000);
    assert.equal(row.missedMs, 4000);
    assert.equal(row.draftGapMs, 1000);
    assert.ok(row.issues.includes('negativeIntrusion'));
    assert.equal(report.totals.outcomes.hit, 0);
});

test('short, non-Latin and single-letter speech does not require long overlap or a minimum word count', () => {
    for (const [language, original] of [['fr', 'Oui'], ['zh', '走'], ['ru', 'Я']]) {
        const short = cue(0, 90, 1, { language, original, de: 'Geh' });
        const report = grade([required(0, 90, 1, language), negative(90, 1000)], [short],
            { srt: draft([{ ...short, end: 1000 }]) });
        assert.equal(report.exitCode, 0);
        assert.equal(first(report).timing.displayEndVsSpeechMs, 910);
        assert.equal(first(report).timing.editorialEndDeltaMs, null);
        assert.equal(first(report).cueCoverage, 1);
        assert.equal(report.totals.meaningUnverified, 1);
    }
    for (const patch of [{ original: '.' }, { language: 'en' }, { language: 'de' }, { sourceLanguage: 'und' },
        { targetLanguage: 'en' }, { audit: 'idiom' }, { meaning: 'wrong' }, { speechConfirmed: false },
        { language: 'en', sourceLanguage: 'fr' }]) {
        assert.equal(grade(undefined, [cue(0, 1000, 1, patch)]).exitCode, 2);
    }
});

test('markup and spacing alone do not supply a visible translation', () => {
    for (const de of ['<i></i>', '&nbsp;', '{\\an8}', '<b>...</b>', ' <i> </i>&nbsp;']) {
        const result = grade(undefined, [cue(0, 1000, 1, { de })]);
        assert.equal(result.exitCode, 2);
        assert.equal(result.scenes[0].cues[0].hasTranslationText, false);
        assert.ok(first(result).issues.includes('noLexicalEvidence'));
    }
    for (const de of ['<i>Ja</i>', '{\\an8}Ja', 'Ja&nbsp;']) {
        assert.equal(grade(undefined, [cue(0, 1000, 1, { de })]).exitCode, 0);
    }
});

test('invisible Unicode does not establish speech and formatting consumes no reading time', () => {
    for (const empty of ['\u3164', '\u115f', '\u1160', '\uffa0', '&#160;', '&#xA0;', '&#x3164;', '&shy;']) {
        for (const key of ['original', 'de']) {
            const result = grade(undefined, [cue(0, 1000, 1, { [key]: empty })]);
            assert.equal(result.exitCode, 2);
            assert.ok(first(result).issues.includes('noLexicalEvidence'));
        }
    }
    for (const de of ['<font color="red">Ja</font>', '{\\pos(373,850)}<i>Ja</i>', '&#74;&#x61;']) {
        const answer = cue(0, 200, 1, { original: '走', language: 'zh', de });
        const result = grade([required(0, 200, 1, 'zh'), negative(200, 1000)], [answer],
            { srt: draft([{ ...answer, end: 1000 }]) });
        assert.equal(result.exitCode, 0);
        assert.equal(result.scenes[0].cues[0].readingCharacters, 2);
    }
    const long = grade(undefined, [cue(0, 1000, 1, { de: '<i>' + 'A'.repeat(21) + '</i>' })]);
    assert.ok(first(long).issues.includes('readingSpeed'));
});

test('speech coverage, endpoint and display thresholds are independent and inclusive', () => {
    for (const [duration, offset, expected] of [[1000, 200, 0], [1000, 201, 2], [2000, 250, 0], [2000, 251, 2]]) {
        const report = grade([required(0, duration)], [cue(offset, duration)]);
        assert.equal(report.exitCode, expected);
        assert.equal(first(report).referenceCoverage, (duration - offset) / duration);
    }
    const windows = [required(0, 1000), negative(1000, 3000)];
    const delayed = grade(windows, [cue(0, 1000)], { srt: draft([cue(1500, 2500)]) });
    assert.equal(first(delayed).timing.displayStartVsSpeechMs, 1500);
    assert.ok(first(delayed).issues.includes('displayTiming'));
    assert.equal(delayed.exitCode, 2);
    const rows = [cue(0, 1000), cue(1000, 2000, 2)];
    const pair = [required(0, 1000), required(1000, 2000, 2)];
    assert.equal(grade(pair, rows).exitCode, 0);
    const paired = grade(pair, rows, { srt: draft([cue(0, 1001), rows[1]]) });
    assert.equal(paired.exitCode, 2);
    assert.ok(paired.scenes[0].cues[1].issues.includes('displayConflict'));
});

test('approved splits cannot hide gaps in speech or display inside an utterance', () => {
    const groups = [{ approved: true, references: [1], cues: [1, 2] }];
    const windows = [required(0, 10000)];
    for (const gap of [2000, 251, 250]) {
        const rows = [cue(0, 4000), cue(4000 + gap, 10000, 2)];
        const result = grade(windows, rows, { groups });
        assert.equal(result.exitCode, gap === 250 ? 0 : 2);
        assert.equal(first(result).assignedGapMs, gap);
        assert.equal(first(result).displayGapMs, gap);
        assert.equal(first(result).issues.includes('internalGap'), gap > 250);
    }
    const rows = [cue(0, 5000), cue(5000, 10000, 2)];
    const srt = draft([cue(0, 4800), cue(5200, 10000, 2)]);
    const result = grade(windows, rows, { groups, srt });
    assert.equal(result.exitCode, 2);
    assert.equal(first(result).assignedGapMs, 0);
    assert.equal(first(result).displayGapMs, 400);
    assert.deepEqual(first(result).issues, ['internalGap']);
});

test('a 200 ms answer can be read for one second without inventing an editorial end time', () => {
    const word = cue(0, 200);
    const options = { srt: draft([cue(0, 1000)]) };
    const free = { ...negative(200, 1000), category: 'silence' };
    const reference = required(0, 200);
    const clean = grade([reference, free], [word], options);
    assert.equal(clean.exitCode, 0);
    assert.equal(clean.semanticApproval, false);
    assert.equal(clean.totals.meaningOpen, 1);
    assert.equal(clean.totals.displayReferenceOpen, 1);
    assert.equal(clean.totals.unknownTarget, 1);
    assert.equal(clean.scenes[0].cues[0].readingExtensionMs, 800);
    assert.equal(first(clean).timing.speechEndDeltaMs, 0);
    assert.equal(first(clean).timing.editorialEndDeltaMs, null);
    const german = { ...free, category: 'german' };
    const collision = grade([reference, german], [word], options);
    assert.equal(collision.exitCode, 2);
    assert.equal(collision.scenes[0].cues[0].displayBlockedMs, 800);
    assert.equal(collision.totals.falseAlarms, 0);
    const editorial = { ...reference, display: { start: 0, end: 500 } };
    const late = grade([editorial, free], [word], options);
    assert.equal(late.exitCode, 2);
    assert.equal(first(late).timing.editorialEndDeltaMs, 500);
    const unknown = grade([reference, free], [{ ...word, language: undefined }], options);
    assert.equal(unknown.exitCode, 2);
    assert.equal(unknown.totals.unknownSource, 1);
    assert.ok(first(unknown).issues.includes('unknownLanguage'));
    const und = grade(undefined, [cue(0, 1000, 1, { targetLanguage: 'und' })]);
    assert.equal(und.totals.unknownTarget, 1);
    assert.ok(!first(und).issues.includes('wrongTarget'));
    for (const targetLanguage of ['mixed', 'mul', 'zxx', 'fr']) {
        const wrong = grade(undefined, [cue(0, 1000, 1, { targetLanguage })]);
        assert.equal(wrong.exitCode, 2);
        assert.equal(wrong.totals.unknownTarget, 0);
        assert.ok(first(wrong).issues.includes('wrongTarget'));
    }
    const conflict = grade(undefined, [cue(0, 1000, 1, { otherLanguage: 'de', sourceLanguage: 'fr' })]);
    assert.ok(first(conflict).issues.includes('languageConflict'));
    assert.equal(conflict.exitCode, 2);
});

test('pairwise tolerances cannot stack to pass a short display or mask inner editorial boundaries', () => {
    for (const [end, detected, rendered] of [[2000, 1750, 1500], [1000, 800, 640], [5000, 4750, 4500]]) {
        const report = grade([required(0, end)], [cue(0, detected)], { srt: draft([cue(0, rendered)]) });
        assert.equal(report.exitCode, 2);
        assert.equal(first(report).displayCoverage, rendered / end);
        assert.ok(first(report).issues.includes(rendered / end < 0.8 ? 'displayUndercoverage' : 'displayTiming'));
    }
    const windows = [
        { ...required(0, 1500), display: { start: 0, end: 500 } },
        { ...required(1500, 3000, 2), display: { start: 2500, end: 3000 } },
    ];
    const groups = [{ approved: true, references: [1, 2], cues: [1] }];
    const report = grade(windows, [cue(0, 3000)], { groups });
    assert.equal(report.exitCode, 2);
    assert.equal(first(report).timing.editorialEndDeltaMs, 2500);
    assert.equal(report.scenes[0].utterances[1].timing.editorialStartDeltaMs, -2500);
    assert.ok(first(report).issues.includes('editorialTiming'));
    for (const w of windows) w.display = { start: 0, end: 3000 };
    assert.equal(grade(windows, [cue(0, 3000)], { groups }).exitCode, 0);
    const short = grade([required(0, 1000), required(1000, 1200, 2)], [cue(0, 1200)],
        { groups, srt: draft([cue(0, 960)]) });
    assert.equal(short.exitCode, 2);
    assert.equal(short.scenes[0].utterances[1].displayCoverage, 0);
});

test('out-of-order display is distinguished from overlapping speech and repeated identical short lines', () => {
    const windows = [required(0, 1000), required(1000, 2000, 2)];
    const repeated = [cue(0, 1000), cue(1000, 2000, 2)];
    assert.equal(grade(windows, repeated).totals.duplicates, 0);
    const reversed = grade(windows, repeated.reverse());
    assert.equal(reversed.exitCode, 2);
    assert.deepEqual(reversed.scenes[0].cues[1].issues, ['displayOrder']);
});

test('only explicit disjoint split / merge decisions can pool coverage and they cannot hide a gap', () => {
    const one = [required(0, 2000)], two = [required(0, 1000), required(1000, 2000, 2)];
    const split = [cue(0, 1000), cue(1000, 2000, 2)], merge = [cue(0, 2000)];
    for (const [windows, rows] of [[one, split], [two, merge]]) {
        assert.equal(grade(windows, rows).exitCode, 2);
        const group = { references: windows.map(w => w.id), cues: rows.map(c => c.id), approved: true };
        const report = grade(windows, rows, { groups: [group] });
        assert.equal(report.exitCode, 0);
        assert.equal(report.totals.outcomes.hit, windows.length);
        assert.equal(report.totals.extras, 0);
        assert.throws(() => grade(windows, rows, { groups: [group, group] }));
        assert.throws(() => grade(windows, rows, { groups: [{ ...group, approved: false }] }));
    }
    const groups = [{ approved: true, references: [1, 2], cues: [1] }];
    assert.equal(grade([required(0, 900), negative(900, 1000, 3), two[1]], merge, { groups }).exitCode, 2);
    assert.equal(grade([required(0, 1900), required(1900, 2000, 2)], [cue(0, 1920)], { groups }).exitCode, 2);
    assert.throws(() => grade(two, [cue(0, 1000)], { groups }));
});

test('uncertainty, an unannotated gap, review, miss and a pure false alarm stay separate', () => {
    const open = grade([{ ...negative(0, 1000), kind: 'uncertain' }], []);
    assert.equal(open.totals.uncertain, 1);
    assert.equal(open.exitCode, 2);
    const gap = grade([required(100, 1000)], [cue(100, 1000)]);
    assert.equal(gap.totals.unmarkedMs, 100);
    assert.equal(gap.exitCode, 2);
    const neg = [negative(0, 1000)];
    assert.equal(grade(neg, []).exitCode, 0);
    assert.equal(grade(neg, []).totals.outcomes.hit, 0);
    const falseAlarm = grade(neg, [cue(0, 1000)]);
    assert.equal(falseAlarm.totals.falseAlarms, 1);
    assert.equal(falseAlarm.exitCode, 2);
    assert.equal(first(grade(undefined, [])).outcome, 'miss');
    const pending = [cue(0, 1000, 1, { status: 'unclear' })];
    assert.equal(first(grade(undefined, pending)).outcome, 'review');
    assert.equal(grade(neg, pending).exitCode, 2);
    assert.equal(first(grade(undefined, [cue(0, 1000, 1, { status: 'german', de: '' })])).outcome, 'miss');
});

test('aborted, missing and failed scenes retain their utterance denominator and never improve a result', () => {
    for (const state of ['aborted', 'missingScene', 'error']) {
        const data = fixture();
        if (state === 'missingScene') data.run.scenes = [];
        else data.run.scenes[0].status = state;
        const report = evaluate(data);
        assert.equal(report.exitCode, 1);
        assert.equal(report.complete, false);
        assert.equal(report.totals.required, 1);
        assert.equal(report.totals.unevaluatedRequiredMs, 1000);
        assert.equal(report.totals.outcomes[state], 1);
        assert.equal(report.totals.outcomes.hit, 0);
    }
    const before = fixture([negative(0, 1000)]);
    const [scene] = before.run.scenes;
    scene.rows = [];
    scene.rowCount = 0;
    scene.srt = '';
    assert.throws(() => evaluate(before), /Prüfdaten/);
});

test('input binding, stream identity and stage hashes survive replay without leaking dialogue', () => {
    const data = fixture();
    const [reference, run, ledger, pins] = frozen(data);
    const report = evaluateV3(reference, run, ledger, pins);
    assert.deepEqual(evaluate(data), report);
    assert.doesNotMatch(JSON.stringify(report), /Oui|"Ja"/);
    const tampered = Buffer.from(run.toString().replace('Oui', 'Non'));
    assert.throws(() => evaluateV3(reference, tampered, ledger, pins));
    assert.throws(() => evaluateV3(reference, run, ledger.subarray(0, 30), pins));
    const hold = grade(undefined, [cue(0, 1000, 1, { audit: 'idiom' })]);
    assert.notEqual(hold.scenes[0].hashes.audit, report.scenes[0].hashes.audit);
    assert.equal(hold.scenes[0].hashes.translation, report.scenes[0].hashes.translation);
    assert.equal(hold.totals.auditHolds, 1);
    assert.equal(hold.exitCode, 2);
    for (const change of [
        x => x.run.scenes.push(x.run.scenes[0]),
        x => x.reference.scenes[0].windows.pop(),
        x => x.run.scenes[0].stream++,
        x => x.run.scenes[0].sourceHash = sha256('other'),
        x => x.run.scenes[0].id++,
        x => x.run.scenes[0].srt = '',
        x => x.run.translation = 'local',
        x => x.inventory.scenes.pop(),
        x => x.run.scenes[0].annotations = [{ id: 1, status: 'german' }],
    ]) {
        const changed = fixture();
        change(changed);
        assert.throws(() => evaluate(changed));
    }
    assert.throws(() => grade(undefined, [cue(0, 1000), cue(0, 1000)]));
    assert.throws(() => grade(undefined, [cue(0, 1000)], { srt: draft([cue(0, 1000, 1, { de: 'Nein' })]) }));
});

test('offline CLI fails closed on truncated input and replays unchanged bytes after recovery', t => {
    const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'v3-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const script = fileURLToPath(new URL('../tools/scene-v3.mjs', import.meta.url));
    function execute(data, truncate) {
        const [ref, run, inventory, pins] = frozen(data);
        const names = ['ref.json', 'data.json', 'inventory.json'];
        [ref, run, inventory].forEach((bytes, i) => writeFileSync(join(root, names[i]),
            truncate && i === 1 ? bytes.subarray(0, 120) : bytes));
        return spawnSync(process.execPath, [script, ...names, ...Object.values(pins)],
            { cwd: root, encoding: 'utf8', windowsHide: true });
    }
    const clean = execute(fixture());
    assert.equal(clean.status, 0);
    assert.equal(JSON.parse(clean.stdout).complete, true);
    const broken = execute(fixture(), true);
    assert.equal(broken.status, 1);
    assert.equal(broken.stdout, '');
    assert.doesNotMatch(broken.stderr, /Oui|data\.json/);
    const repeat = execute(fixture());
    assert.equal(repeat.stdout, clean.stdout);
    assert.equal(execute(fixture(undefined, [])).status, 2);
});

test('a failed control generator and an interrupted analysis clean only their own temporary WAVs', async t => {
    const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'v3-controls-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, 'keep.wav'), 'marker');
    let attempts = 0;
    const stub = t.mock.method(childProcess, 'spawnSync', (_, args) => {
        writeFileSync(args.at(-1), 'partial');
        return { status: ++attempts === 2 ? 1 : 0 };
    });
    syncBuiltinESMExports();
    t.after(() => { stub.mock.restore(); syncBuiltinESMExports(); });
    await assert.rejects(withControls(root, 'stub', () => assert.fail()), /Prüfdaten/);
    assert.deepEqual(readdirSync(root), ['keep.wav']);
    await assert.rejects(withControls(root, 'stub', async cases => {
        assert.equal(cases.length, 8);
        throw new Error('interrupted');
    }), /interrupted/);
    assert.deepEqual(readdirSync(root), ['keep.wav']);
});

test('activity and raw timing remain observations, and absent or altered inputs stay distinguishable', () => {
    const data = fixture();
    const baseline = evaluate(data);
    const original = baseline.scenes[0].cues[0];
    assert.equal(original.activity, null);
    assert.equal(original.raw, null);
    const raw = { start: 0, end: 990 };
    const activity = { frames: 2, speech: 0, music: 2 };
    data.run.scenes[0].annotations = [{ id: 1, raw, activity, meaning: 'correct', targetLanguage: 'de' }];
    const current = evaluate(data);
    assert.equal(current.exitCode, 0);
    assert.equal(current.semanticApproval, false);
    assert.deepEqual(current.scenes[0].cues[0].activity, activity);
    assert.deepEqual(current.scenes[0].cues[0].raw, raw);
    assert.notEqual(current.scenes[0].hashes.asr, baseline.scenes[0].hashes.asr);
    activity.speech = 3;
    assert.throws(() => evaluate(data));
});

test('noSpeech without a review folder requires a complete, verified empty GPU decode', t => {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'v3-silence-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const folder = join(dir, 'runs', 'queue', '0123456789abcdef');
    const group = join(folder, 'whisper-0');
    mkdirSync(group, { recursive: true });
    const entry = { index: 1, lines: 0, windows: [{ result: 'noSpeech' }] };
    const source = { path: join(dir, 'media', 'scene-1.mp4'), durationMs: 40000, audioStreamIndex: 0 };
    const record = { completed: [0, 20000], gpu: true, interrupted: false, exitCode: 0, probe: false };
    writeFileSync(join(folder, 'film.json'), JSON.stringify({ source }));
    writeFileSync(join(group, 'gruppe.json'), JSON.stringify(record));
    const check = () => emptySnapshot(dir, entry, source);
    for (const ms of [0, 20000]) {
        assert.throws(check);
        const path = join(folder, 'clip-' + ms + '.json');
        writeFileSync(path, JSON.stringify({ rows: [], digest: digest([path, []]) }));
    }
    assert.deepEqual(check().rows, []);
    assert.throws(() => emptySnapshot(dir, { ...entry, index: 2 }, source));
    writeFileSync(join(group, 'gruppe.json'), JSON.stringify({ ...record, gpu: false }));
    assert.throws(check);
    writeFileSync(join(group, 'gruppe.json'), JSON.stringify(record));
    writeFileSync(join(folder, 'clip-0.json'), JSON.stringify({ rows: [], digest: sha256('wrong') }));
    assert.throws(check);
});
