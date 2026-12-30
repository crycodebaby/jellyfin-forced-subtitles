import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditRows, auditTranslations, applyAudit, recoverTranslations, markRepetitions, confirmSpeech } from '../subtitle-queue.mjs';
import { assembleReview, interruptibleTranslation, validateRows, makeDraft, subtitleLines } from '../subtitle-queue.mjs';

const cue = { id: 1, start: 0, end: 2400, original: 'Hello there!', language: 'en' };
const translated = { id: 1, sourceLanguage: 'en', status: 'foreign', de: 'Guten Tag!' };

test('a verified switch within a German window survives but German paraphrases do not', () => {
    const line = {...cue,original:'Ja, muchas gracias por todo!',language:'de',sourceLanguage:'mixed',
        audit:'ok',de:'Danke für alles!',wordConfidence:0.95};
    const probe = {...line,original:'Gut. Ja, muchas gracias por todo. Bis bald.',wordConfidence:0.65};
    assert.ok(confirmSpeech(line,[probe]));
    assert.equal(confirmSpeech(line,[{...probe,mixedAudio:true}]),false);
    assert.equal(confirmSpeech({...line,audit:'uncertain'},[probe]),false);
    const de = {...line,original:'Komm, wir dürfen nicht aufgeben.',de:'Komm, wir sollten nicht aufgeben.'};
    assert.equal(confirmSpeech(de,[de]),false);
});

test('a short overlapping German reading can expose a translation of the dub', () => {
    const line = {...cue,...translated,end:3000,run:'a'};
    const german = {...cue,original:'Guten Tag.',start:1800,end:2600,language:'de',status:'unclear',run:'b'};
    assert.deepEqual(makeDraft([line,german]),[]);
    assert.equal(line.status,'unclear');
    assert.equal(makeDraft([{...line,status:'foreign'},{...german,original:'Anderer Satz.'}]).length,1);
});

test('short subtitles use spare display time without crossing the next cue or film end', () => {
    const rows = [0,850,2400].map(start=>({...cue,...translated,start,end:start+350}));
    const draft = makeDraft(rows,3000);
    assert.match(draft[0],/--> 00:00:00,850/);
    assert.match(draft[1],/--> 00:00:01,850/);
    assert.match(draft[2],/--> 00:00:03,000/);
    assert.equal(rows[0].end,350);
});

test('a short second decode must agree in time, language and wording', () => {
    assert.ok(confirmSpeech(cue,[{...cue,original:'Hello, there.'}]));
    for (const change of [{original:'Hello where?'},{original:'*Gunshot*'},{language:'de'},
        {musicOnly:true},{mixedAudio:true},{start:3000,end:5000}]) {
        assert.equal(confirmSpeech(cue,[{...cue,...change}]),false);
    }
    assert.equal(confirmSpeech(cue,[]),false);
});

test('one-word matches require independent confidence and plausible duration', () => {
    const line = {...cue,original:'Go!',languageProbability:0.8};
    const probe = {...line,wordConfidence:0.91};
    assert.ok(confirmSpeech(line,[probe]));
    for (const change of [{wordConfidence:0.12},{languageProbability:0.4},{wordConfidence:0.56}]) {
        assert.equal(confirmSpeech(line,[{...probe,...change}]),false);
    }
    assert.equal(confirmSpeech({...line,end:7000},[probe]),false);
    assert.ok(confirmSpeech({...line,languageProbability:0.95},[{...probe,wordConfidence:0.56}]));
});

test('hold long repeated phrases across boundaries and isolated sound labels without dropping spoken sentences', () => {
    const items = [0,2500,5000,14000].map(start=>({...cue,start,end:start+2400}));
    markRepetitions(items);
    assert.deepEqual(items.map(c=>assembleReview(c,translated).status), ['unclear','unclear','unclear','foreign']);
    for (const original of ['-Взрывы!', '*Gunshot*', 'Explosionen!']) {
        assert.equal(assembleReview({...cue,original},translated).status,'unclear');
    }
    assert.equal(assembleReview({...cue,original:'I heard explosions.'}, {...translated,de:'Ich hörte Explosionen.'}).status,'foreign');
});

test('malformed language code isolates one cue and keeps correct neighbors', async t => {
    const cues = [1,2,3].map(id=>({...cue,id}));
    t.mock.method(globalThis,'fetch',(_,opts)=>{
        const inputs=JSON.parse(JSON.parse(opts.body).messages.at(-1).content);
        const rows=inputs.map(({id})=>({...translated,id,sourceLanguage:id===2?'English':'en'}));
        return Response.json({message:{content:JSON.stringify({rows})}});
    });
    const rows=await recoverTranslations(cues,()=>{});
    assert.deepEqual(rows.map(r=>[r.id,r.status]),[[1,'foreign'],[2,'unclear'],[3,'foreign']]);
    const held=assembleReview(cues[1],rows[1]);
    assert.equal(held.de,'');
    assert.match(held.reason,/Sprachcode/);
    assert.deepEqual(makeDraft([held]),[]);
});

test('connection failures are never mistaken for a bad translation row', async t=>{
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('offline-test')});
    await assert.rejects(recoverTranslations([cue],()=>{}),/offline-test/);
});

test('semantic QA rejects reordered, incomplete, duplicate and invented verdicts', () => {
    const a = {id: 1, verdict:'ok'}, b = {id: 3, verdict:'meaning'};
    for (const bad of [null, [], [a], [b,a], [a,a], [a,b,b], [a,null], [a,{id:3,verdict:'pass'}]]) {
        assert.throws(() => auditRows([{id:1},{id:3}], bad), /Bedeutungsprüfung/);
    }
    assert.deepEqual(auditRows([{id:1},{id:3}], [a,b]), [a,b]);
});

test('semantic holds preserve evidence and never create automatic subtitles', () => {
    for (const verdict of ['grammar','meaning','omission','uncertain','address','idiom','transcript']) {
        const row = {...cue, ...translated};
        applyAudit(row, verdict);
        assert.equal(row.status,'unclear');
        assert.equal(row.de, translated.de);
        assert.match(row.reason,/Bedeutungsprüfung/);
        assert.deepEqual(makeDraft([row]), []);
    }
    const row = {...cue, ...translated, original:'Take 12.', de:'Nimm 21.'};
    applyAudit(row, 'ok');
    assert.match(row.reason,/Zahlen/);
    assert.deepEqual(makeDraft([row]), []);
});

test('audit holds malformed results for review and binds cache to both texts', async t => {
    const dir = mkdtempSync(join(tmpdir(), 'jfs-audit-'));
    t.after(() => rmSync(dir, {recursive:true,force:true}));
    let calls = 0;
    const candidate = {...cue, ...translated, run:'private-path'};
    const check = () => auditTranslations([candidate,{...cue,id:2,status:'music'},{...cue,id:3,status:'unclear'}],dir,()=>{});
    t.mock.method(globalThis, 'fetch', (url, opts) => {
        const input = JSON.parse(JSON.parse(opts.body).messages.at(-1).content);
        assert.deepEqual(input,[{id:1,original:candidate.original,de:candidate.de}]);
        const content = ++calls === 1 ? '{}' : JSON.stringify({rows:[{id:1,verdict:'ok'}]});
        return Response.json({message:{content}, choices:[{message:{content}}]});
    });
    await check();
    assert.equal(candidate.status, 'unclear');
    assert.equal(candidate.audit, 'uncertain');
    assert.deepEqual(makeDraft([candidate]), []);
    Object.assign(candidate, translated);
    assert.deepEqual(readdirSync(dir), []);
    await check();
    await check();
    assert.equal(calls, 2);
    candidate.de = 'Hallo!';
    await check();
    candidate.original = 'Hello!';
    await check();
    assert.equal(calls, 4);
    assert.equal(candidate.audit, 'ok');
});

test('formal requests after informal subjects are held for the editor', () => {
    for (const [sourceLanguage, original, flag] of [
        ['fr', 'Tu veux venir ?', true], ['es', '¿Tú quieres venir?', true],
        ['it', '— Tu vuoi venire?', true], ['es', 'Tu amigo quiere venir.', false],
        ['fr', 'Vous voulez venir ?', false], ['en', 'Tu is a name.', false],
    ]) {
        const row = assembleReview({ ...cue, original }, { ...translated, sourceLanguage, de: 'Möchten Sie kommen?' });
        assert.equal(row.status, flag ? 'unclear' : 'foreign');
        assert.equal(row.de, 'Möchten Sie kommen?');
        assert.equal(makeDraft([row]).length, flag ? 0 : 1);
    }
    const french = { ...cue, original: 'Tu veux venir ?' };
    for (const de of ['Möchtest du kommen?', 'Wollen sie kommen?']) {
        assert.equal(assembleReview(french, { ...translated, sourceLanguage: 'fr', de }).status, 'foreign');
    }
});

test('sound labels and short hallucinations across a whole window are kept for listening', () => {
    for (const original of ['*Loud noise*', '[Applause]', '[Silence]']) {
        const row = assembleReview({ ...cue, original }, translated);
        assert.equal(row.status, 'unclear');
        assert.ok(row.reason);
        assert.equal(makeDraft([row]).length, 0);
    }
    assert.equal(assembleReview({ ...cue, end: 24000 }, translated).status, 'unclear');
    assert.equal(assembleReview({ ...cue, original: 'Please stop the music!' }, translated).status, 'foreign');
});

test('TV subtitles preserve words, prefer phrase boundaries and never add a third line', () => {
    const text = 'Ich wollte dir nur sagen, dass du hier willkommen bist.';
    assert.equal(subtitleLines(text), 'Ich wollte dir nur sagen,\r\ndass du hier willkommen bist.');
    assert.equal(subtitleLines('a'.repeat(60)), 'a'.repeat(60));
    for (const de of [text, 'Zwei Wörter', 'ä'.repeat(40) + ' ' + 'Ö'.repeat(42), 'Eine ' + 'a'.repeat(51)]) {
        const row = assembleReview(cue, { ...translated, de });
        const [block] = makeDraft([row]);
        const lines = block.split('\r\n').slice(2);
        assert.ok(lines.length <= 2);
        assert.equal(lines.join(' '), de);
        assert.equal(row.de, de);
        if (de.length > 48) assert.match(row.reason, /Lesezeit/);
    }
});

test('low confidence and inconsistent language labels require review without losing text', () => {
    for (const [source, row] of [
        [{ ...cue, wordConfidence: 0.4 }, translated],
        [{ ...cue, language:'de', wordConfidence: 0.641 }, translated],
        [{ ...cue, wordConfidence: 0.572 }, {...translated,sourceLanguage:'mixed'}],
        [cue, { ...translated, sourceLanguage: 'de' }],
        [cue, { ...translated, sourceLanguage: 'de-AT' }],
        [cue, { ...translated, status: 'german', de: '' }],
    ]) {
        const review = assembleReview(source, validateRows([source], [row])[0]);
        assert.equal(review.status, 'unclear');
        assert.ok(review.reason);
        assert.equal(review.de, row.de);
    }
    for (const code of ['en', 'mixed', 'ja', 'fr-CA']) {
        const [row] = validateRows([cue], [{ ...translated, sourceLanguage: code }]);
        assert.equal(assembleReview({ ...cue, wordConfidence: 0.7 }, row).status, 'foreign');
    }
    for (const code of [null, 1, 'a b', 'de\nfr', 'Deutsch']) {
        assert.throws(() => validateRows([cue], [{ ...translated, sourceLanguage: code }]));
    }
});

test('stop aborts a blocked translation request and preserves the exact stop reason', { timeout: 5000 }, async t => {
    let started = false, aborted = false;
    const stop = Symbol('stop');
    t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
        started = true;
        signal.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('interrupted'));
        }, { once: true });
    }));
    await assert.rejects(interruptibleTranslation([cue], () => { if (started) throw stop; }), error => error === stop);
    assert.ok(aborted);
});

test('llama.cpp mode only uses loopback, requests structured translations and checks IDs', async t => {
    const old = process.env.JFS_LLAMA_PORT;
    process.env.JFS_LLAMA_PORT = '18764';
    t.after(() => {
        if (old === undefined) delete process.env.JFS_LLAMA_PORT;
        else process.env.JFS_LLAMA_PORT = old;
    });
    const api = await import('../subtitle-queue.mjs?llama-test');
    let id = 1;
    t.mock.method(globalThis, 'fetch', (url, opts) => {
        assert.equal(url, 'http://127.0.0.1:18764/v1/chat/completions');
        assert.equal(opts.redirect, 'error');
        const schema = JSON.parse(opts.body).response_format.json_schema.schema;
        assert.ok(schema.properties.rows.items.required.includes('sourceLanguage'));
        const content = JSON.stringify({ rows: [{ ...translated, id }] });
        return Response.json({ choices: [{ message: { content } }] });
    });
    assert.deepEqual(await api.interruptibleTranslation([cue], () => {}), [translated]);
    id = 9;
    await assert.rejects(api.interruptibleTranslation([cue], () => {}), /zuordnen/);
    process.env.JFS_LLAMA_PORT = '80@outside.invalid';
    await assert.rejects(import('../subtitle-queue.mjs?invalid-port'), /Portnummer/);
});
