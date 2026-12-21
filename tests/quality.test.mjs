import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
    batchSize, reconcile, validateRows, assembleReview, makeDraft, speechEnd, consensusLanguage, detectedProbability, languageProbes,
    loadCheckpoint, saveCheckpoint, markComplete, isComplete, whisperTiming,
} from '../subtitle-queue.mjs';

test('zero duration at 41:20 leaves only a listening marker, never a draft', () => {
    const clip = {core:2480000, start:2478000, frames:[]};
    const segment = {offsets:{from:2000,to:2000},text:'Hola'};
    const marker = whisperTiming(segment,clip,2480300);
    assert.deepEqual(marker,{start:2480000,end:2480300,evidence:{timingUnclear:true}});
    const row = assembleReview({...marker,...marker.evidence,original:'Hola'}, {status:'foreign',de:'Hallo'});
    assert.equal(row.status,'unclear');
    assert.equal(row.de,'');
    assert.deepEqual(makeDraft([row]),[]);
    assert.equal(whisperTiming(segment,clip,2480000),null);
    assert.equal(whisperTiming(segment,clip,2490000,true),null);
    assert.equal(whisperTiming({...segment,text:'...'},clip,2490000),null);
    assert.throws(()=>whisperTiming({...segment,offsets:{from:2,to:1}},clip,2490000),/Ungültige/);
    assert.equal(whisperTiming({...segment,offsets:{from:2000,to:4000}},clip,2490000).end,2482000);
});

test('language confidence belongs to the correct Whisper input, including a missing log line', () => {
    const log = "main: processing 'a.wav'\r\nmain: processing 'b.wav'\r\n" +
        'whisper_full_with_state: auto-detected language: fr (p = 0.750000)\r\n';
    assert.equal(detectedProbability(log,0,'fr'),null);
    assert.equal(detectedProbability(log,1,'fr'),0.75);
    assert.equal(detectedProbability(log,1,'en'),null);
    assert.equal(detectedProbability(log,2,'fr'),null);
    assert.equal(detectedProbability(log.replace('0.750000','1.750000'),1,'fr'),null);
});

test('language probes cover every millisecond of the core without overrunning either end', () => {
    assert.deepEqual(languageProbes(0,11999),[]);
    for (let span=12000;span<=20000;span++) {
        const offsets = languageProbes(20000,span);
        assert.equal(offsets[0],20000);
        assert.equal(offsets.at(-1)+4000,20000+span);
        assert.ok(offsets.slice(1).every((n,i)=>n-offsets[i]<=4000 && n>offsets[i]));
    }
});

test('forced decoding needs unanimous confident speech probes in one distinct language', () => {
    const fr = [{language:'fr',languageProbability:0.73,original:'Je suis ici.'}];
    assert.equal(consensusLanguage('en',[fr,fr,fr]),'fr');
    assert.equal(consensusLanguage('en',[fr,fr,fr,fr]),'fr');
    assert.equal(consensusLanguage('en',[fr,fr,fr,[]]),null);
    assert.equal(consensusLanguage('fr',[fr,fr,fr]),null);
    assert.equal(consensusLanguage('en',[fr,fr]),null);
    assert.equal(consensusLanguage('en',[fr,[],fr]),null);
    for (const patch of [{language:'de'},{languageProbability:null},{languageProbability:0.69},
        {musicOnly:true},{mixedAudio:true},{original:'[Music]'},{original:'...'}]) {
        assert.equal(consensusLanguage('en',[fr,fr,[{...fr[0],...patch}]]), null);
    }
});

test('a disputed clause keeps the rest of that sentence out of the automatic draft', () => {
    const lines = ['Wenn es regnet,','bleiben wir hier,','bis die Sonne scheint.','Ein neuer Satz.'];
    for (const hold of [0,1,2]) {
        const rows = lines.map((de,i)=>({de,start:i*1000,end:(i+1)*1000,language:'en',
            status:i===hold?'unclear':'foreign'}));
        const draft = makeDraft(rows);
        assert.equal(draft.length,1);
        assert.match(draft[0],/Ein neuer Satz/);
        assert.ok(rows.slice(0,3).every(r=>r.status==='unclear'));
    }
});

test('very short echoes remain reviewable and ordinary repetitions survive', () => {
    const cue = {status:'foreign', original:'Yes.', de:'Ja.', start:0,end:900};
    const echo = {...cue,start:900,end:1040};
    assert.equal(makeDraft([{...cue},echo]).length,1);
    assert.equal(echo.status,'unclear');
    assert.equal(makeDraft([{...cue},{...cue,start:900,end:1400}]).length,2);
});

function folder(t) {
    const path = mkdtempSync(join(tmpdir(), 'jfs-quality-'));
    t.after(() => rmSync(path, { recursive: true, force: true }));
    return path;
}

test('batch sizes are positive bounded integers', () => {
    assert.equal(batchSize(), 16);
    for (let i = 1; i <= 16; i++) assert.equal(batchSize(String(i)), i);
    for (const bad of ['', '0', '-1', '1.5', 'Infinity', '17', '1e2']) assert.throws(() => batchSize(bad));
});

const edge = { start: 20010, end: 20700, language: 'de', original: 'Merci!', run: 'a', edge: true };
const core = { ...edge, start: 20050, original: 'merci.', edge: false, run: 'b' };
const foreign = { id: 1, de: 'Danke!', status: 'foreign' };

test('timing jitter does not duplicate a phrase or suppress a later repetition', () => {
    const cues = reconcile([core, { ...core, start: 22000, end: 23100 }, edge]);
    assert.deepEqual(cues.map(c => [c.id, c.run, c.start]), [[1, 'b', 20050], [2, 'b', 22000]]);
});

test('one stretched detection can only match one of two repeated calls', () => {
    const first = { ...edge, start: 20010, end: 20210 };
    const second = { ...edge, start: 20270, end: 20700 };
    const stretched = { ...core, start: 20000, end: 20730 };
    const result = reconcile([first, second, stretched]);
    assert.deepEqual(result.map(cue => [cue.run, cue.start]), [['b', 20000], ['a', 20010]]);
    assert.deepEqual(reconcile([stretched, second, first]), result);
    assert.equal(assembleReview(result[1], foreign).status, 'unclear');
});

test('matching does not discard simultaneous alternatives, distinct accents or same-pass cues', () => {
    for (const other of [
        { ...edge, original: 'Mercí' },
        { ...edge, run: core.run },
        { ...edge, original: 'Merci beaucoup' },
        { ...edge, start: 20600, end: 21000 },
    ]) assert.equal(reconcile([core, other]).length, 2);
    assert.equal(reconcile([{ ...edge, original: 'Sí!' }, { ...core, original: 'SI\u0301.' }]).length, 1);
});

const greeting = {
    ...edge, start: 38000, end: 42000, language: 'fr',
    original: 'Merci pour votre accueil à la gare, monsieur Bellmont.',
};
const greetingCore = {
    ...greeting, run: 'b', edge: false, end: 41080,
    original: greeting.original.replace('Bellmont', 'Bellmonte'),
};

test('a trailing name variant in a long greeting keeps the core and its alternative spelling', () => {
    const result = reconcile([greeting, greetingCore]);
    assert.deepEqual(result, [{ ...greetingCore, otherOriginal: greeting.original, id: 1 }]);
    assert.deepEqual(reconcile([greetingCore, greeting]), result);
    assert.equal(reconcile([greeting, { ...greetingCore, end: 40800 }]).length, 1);
    assert.equal(reconcile([greeting, { ...greetingCore, end: 40799 }]).length, 2);
    assert.equal(reconcile([greeting, { ...greetingCore, run: greeting.run }]).length, 2);
    assert.equal(reconcile([greeting, { ...greetingCore, edge: true }]).length, 2);
});

test('near matches never discard number, negation, short word or other dialogue changes', () => {
    for (const [left, right] of [
        ['Bellmont', 'Bellmonte 1'],
        ['Bellmont 14567890', 'Bellmont 14567891'],
        ['Bellmont', 'Belmont'],
        ['Bellmont', 'Bellemont'],
        ['Bellmont', 'Bellmonte aussi'],
        ['Bell', 'Belle'],
        ['deux', 'deux! non'],
        ['pas', 'par'],
        ['niemals', 'niemal'],
        ['Non', 'Oui'],
        ['entendre', 'entendree'],
    ]) {
        const pair = [left, right].map((name, i) => ({
            ...[greeting, greetingCore][i], original: greeting.original.replace('Bellmont', name),
        }));
        assert.equal(reconcile(pair).length, 2, left + ' / ' + right);
    }
    assert.equal(reconcile([{ ...greeting, original: 'Bonjour Bellmont!' },
        { ...greetingCore, original: 'Bonjour Bellmonte!' }]).length, 2);
});

test('adjacent cores can both classify the same name as an edge hit', () => {
    const first = { ...greeting, coreStart: 20000 };
    const second = { ...greetingCore, edge: true, coreStart: 40000 };
    const merged = reconcile([first, second]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].otherOriginal, second.original);
    assert.equal(assembleReview(merged[0], foreign).status, 'unclear');
    assert.equal(reconcile([first, { ...second, coreStart: 60000 }]).length, 2);
    assert.equal(reconcile([first, { ...second, language: 'es' }]).length, 2);
});

test('a trailing punctuation timestamp cannot keep a question on screen for 15 seconds', () => {
    const offsets = { from: 7000, to: 22000 };
    const token = { text: ' ici', offsets: { from: 9180, to: 10000 } };
    const tail = { text: ' ?', offsets: { from: 10000, to: 22000 } };
    assert.equal(speechEnd({ offsets, tokens: [token, tail] }), 10350);
    for (const tokens of [[], [token], [tail], [token, tail, { text: ' oui', offsets: { to: 21500 } }],
        [token, { text: ' suite' }, tail], [token, { ...tail, offsets: { from: 15000, to: 22000 } }]]) {
        assert.equal(speechEnd({ offsets, tokens }), 22000);
    }
});

test('a copied sentence and strong cross-language disagreement stay out of drafts', () => {
    const source = { ...core, original: 'Darf ich hier sitzen?' };
    const copy = assembleReview(source, { ...foreign, de: 'Darf ich hier sitzen.' });
    assert.equal(copy.status, 'unclear');
    const other = { ...source, start: 20000, end: 21000, run: 'other', language: 'it',
        original: 'Buon giorno!', status: 'foreign', de: 'Guten Tag!' };
    const german = { ...source, status: 'german' };
    for (const row of [german, { ...german, status: 'unclear' }]) {
        const conflict = { ...other };
        assert.equal(makeDraft([conflict, row]).length, 0);
        assert.match(conflict.reason, /Nachbarabschnitt/);
    }
    assert.equal(makeDraft([other, { ...german, start: 20600 }]).length, 1);
});

test('exact word matches take priority over a closer spelling variant', () => {
    const exact = { ...greetingCore, original: greeting.original, end: 40600 };
    const result = reconcile([greeting, exact, greetingCore]);
    assert.equal(result.length, 2);
    assert.ok(result.every(cue => !cue.edge && !cue.otherOriginal));
});

test('a short foreign-language signal survives a merge even if the core was classified German', () => {
    const [merged] = reconcile([{ ...edge, language: 'fr' }, core]);
    assert.equal(merged.run, core.run);
    assert.equal(merged.language, core.language);
    assert.equal(merged.otherLanguage, 'fr');
    const review = assembleReview(merged, { status: 'german', de: '' });
    assert.equal(review.status, 'unclear');
    assert.match(review.reason, /fr/);
    assert.equal(assembleReview(merged, foreign).status, 'foreign');
    assert.equal(core.otherLanguage, undefined);
});

test('a long film retains every core line and stable IDs across repeated window boundaries', () => {
    const cues = [];
    for (let i = 0; i < 7200; i++) {
        const start = i * 1000;
        const run = Math.floor(i / 20);
        const cue = { ...core, original: 'Encore !', start, end: start + 800, run };
        cues.push(cue);
        if (i % 20 < 2 && run) cues.push({ ...cue, start: start + 70, run: run - 1, edge: true });
        if (i % 20 >= 18 && i < 7180) cues.push({ ...cue, end: cue.end - 90, run: run + 1, edge: true });
    }
    const result = reconcile(cues.reverse());
    assert.equal(result.length, 7200);
    assert.ok(result.every((cue, i) => !cue.edge && cue.id === i + 1 && cue.start === i * 1000));
});

test('a short switch heard only outside the core remains visible for review', () => {
    const cues = reconcile([edge, { ...core, original: 'Weiter!' }]);
    assert.equal(cues.length, 2);
    const row = assembleReview(cues[0], foreign);
    assert.equal(row.status, 'unclear');
    assert.equal(row.de, 'Danke!');
    assert.equal(makeDraft([row]).length, 0);
    assert.match(row.reason, /Rand/);
});

test('short language conflicts and conflicting scripts require human review', () => {
    const german = { status: 'german', de: '' };
    assert.equal(assembleReview({ ...core, language: 'fr' }, german).status, 'unclear');
    assert.equal(assembleReview({ ...core, original: 'Hallo, привет!' }, german).status, 'unclear');
    assert.equal(assembleReview({ ...core, original: 'Hallo!' }, german).status, 'german');
});

test('non-Latin letters need review even in a long mixed-language cue', () => {
    const german = { status: 'german', de: '' };
    const long = { ...core, end: 26500 };
    for (const original of ['Los, はやく!', 'שלום', 'ขอบคุณ', 'धन्यवाद', 'بله', 'Շնորհակալություն']) {
        assert.equal(assembleReview({ ...long, original }, german).status, 'unclear', original);
    }
    assert.equal(assembleReview({ ...long, original: '♪ Musik ♪' }, german).status, 'music');
    for (const original of ['Grüß dich!', '♪ Was für Musik?', '‚Cafe\u0301‘ …', 'Na, 3:2?']) {
        assert.equal(assembleReview({ ...long, original }, german).status, 'german', original);
    }
});

test('malformed translations cannot introduce invalid cues or lose row alignment', () => {
    const rows = [{ id: 2, status: 'german', de: '' }, foreign];
    const cues = [{ id: 1 }, { id: 2 }];
    assert.deepEqual(validateRows(cues, rows), [foreign, rows[0]]);
    for (const bad of [null, [], [foreign, foreign], [rows[0], { ...foreign, id: 3 }]]) {
        assert.throws(() => validateRows(cues, bad));
    }
    for (const de of ['', ' ', 'x\n\n2', '00 --> 01', '<script>', 'x'.repeat(501)]) {
        assert.throws(() => validateRows(cues, [rows[0], { ...foreign, de }]));
    }
    assert.throws(() => validateRows(cues, [foreign, { ...rows[0], de: 'unerwartet' }]));
});

test('overlapping translations stay in the review but do not invalidate SRT timing', () => {
    const rows = [core, { ...core, start: 20500 }, { ...core, start: 20700, end: 21800 }]
        .map(cue => assembleReview(cue, foreign));
    const draft = makeDraft(rows);
    assert.equal(draft.length, 2);
    assert.equal(rows[1].status, 'overlap');
    assert.match(draft[1], /^2\r\n00:00:20,700 --> 00:00:21,800/);
});

test('even valid JSON cannot reuse stale translations or tampered checkpoints', t => {
    const file = join(folder(t), 'cache.json');
    const key = ['sample-model', core];
    saveCheckpoint(file, key, []);
    assert.deepEqual(loadCheckpoint(file, key), []);
    saveCheckpoint(file, key, [foreign]);
    assert.deepEqual(loadCheckpoint(file, key), [foreign]);
    assert.equal(loadCheckpoint(file, ['sample-model', edge]), null);
    writeFileSync(file, readFileSync(file, 'utf8').replace('Danke!', 'Hallo!'));
    assert.equal(loadCheckpoint(file, key), null);
    writeFileSync(file, '{');
    assert.equal(loadCheckpoint(file, key), null);
});

test('a completed review requires all generated artifacts including the draft', t => {
    const dir = folder(t);
    const names = ['review.json', 'film.json', 'Transkript.txt', 'Pruefliste.tsv', 'Entwurf.de.forced.srt'];
    for (const name of names) writeFileSync(join(dir, name), '[]');
    markComplete(dir, true);
    assert.equal(isComplete(dir), true);
    writeFileSync(join(dir, 'Bearbeitet.de.forced.srt'), 'manual edits');
    assert.equal(isComplete(dir), true);
    for (const name of names) {
        writeFileSync(join(dir, name), 'corrupt');
        assert.equal(isComplete(dir), false, name);
        writeFileSync(join(dir, name), '[]');
    }
});
