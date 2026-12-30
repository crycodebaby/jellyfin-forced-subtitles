import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { approveHandoff, createOutbox, openOutbox } from '../tools/media-handoff.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const { privateKey } = generateKeyPairSync('ed25519');
const base = 'http://127.0.0.1:1';
const job = { target:{schemaVersion:1, rulesVersion:1, editionId:'example', assetRevision:hash('source'),
    audioTrackId:hash(hash('source')+'/1'), audioIndex:1, durationMs:2000,
    language:'de', purpose:'forced', timeBase:'edition-ms', format:'srt'},
    expectedPreviousRevision:null, writer:randomUUID(), reader:randomUUID() };
const none = approveHandoff(job,'not_required',privateKey);
const text = '1\n00:00:00,000 --> 00:00:01,000\nGuten Morgen!\n';

function fixture(t) {
    const dir = mkdtempSync(join(tmpdir(),'klara-handoff-'));
    const file = join(dir,'outbox.sqlite');
    let active;
    t.after(() => {
        active?.close();
        rmSync(dir,{recursive:true,force:true});
    });
    createOutbox(file);
    return {dir, file, open() { return active = openOutbox(file); }};
}

function review(dir, reviewedIds = [1]) {
    const data = (name, value) => {
        const bytes = typeof value === 'string' ? value : JSON.stringify(value);
        writeFileSync(join(dir,name),bytes);
        return hash(bytes);
    };
    const path = join(dir,'film.mkv');
    data('film.mkv','source');
    const {size,mtimeMs} = statSync(path);
    const approved = data('Redaktion.json',{ version:1, reviewedIds,
        filmSha256:data('film.json',{source:{path,size,mtimeMs,durationMs:2000,audioStreamIndex:1}}),
        reviewSha256:data('review.json',[{start:0,end:1000,original:'Sample',de:'Test',status:'foreign'}]),
        approvedSha256:data('Freigabe.de.forced.srt',text), editedSha256:data('Bearbeitet.de.forced.srt',text),
        finalBlockHashes:[hash(text)] });
    return approveHandoff(job,'publish',privateKey,approved);
}

function answer(body, version = 1, revision = randomUUID()) {
    const request = JSON.parse(body);
    return {...job.target, operationId:request.operationId, fingerprint:hash(body), decision:request.decision,
        revision, activeRevision:revision, version, catalogVersion:version, state:'active',
        verifiedAt:new Date().toISOString(), vtt:null, vttHash:null, sha256:null, cueCount:0};
}

// Die Blockade sitzt ausschließlich im Kindprozess, jeweils direkt an der echten SQLite-Grenze.
if (process.argv[2] === '--crash') {
    const [file, phase, stage] = process.argv.slice(3);
    const queue = openOutbox(file);
    const id = stage === 'receipt' ? queue.queueDecision(job,none) : null;
    const exec = DatabaseSync.prototype.exec;
    DatabaseSync.prototype.exec = function(sql) {
        if (sql !== 'COMMIT') return exec.call(this,sql);
        if (phase === 'after') exec.call(this,sql);
        process.send({phase,stage});
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
    };
    if (id) {
        let saved;
        globalThis.fetch = async (_,options) => {
            if (options.body) saved = answer(options.body);
            return Response.json(saved);
        };
        await queue.deliver(id,base,job);
    } else queue.queueDecision(job,none);
    throw new Error('Commit wurde nicht erreicht.');
}

test('Keine Freigabe aus Entwurf, fremder Bindung, geändertem Text oder bloßem Prüfwert',async t => {
    const {dir,open} = fixture(t);
    const q = open();
    assert.throws(() => approveHandoff(job,'publish',null,hash(text)));
    assert.throws(() => q.queueDecision(job,{...none}));
    assert.throws(() => q.queueDecision({...job,expectedPreviousRevision:randomUUID()},none));
    assert.throws(() => approveHandoff({...job,target:{...job.target,audioTrackId:hash('wrong')}},'withdraw',privateKey));
    await assert.rejects(q.queueApproved(dir,job,review(dir,[])));
    const approval = review(dir);
    await assert.rejects(q.queueApproved(dir,{...job,target:{...job.target,editionId:'other'}},approval));
    writeFileSync(join(dir,'Bearbeitet.de.forced.srt'),'other');
    await assert.rejects(q.queueApproved(dir,job,approval));
    const valid = review(dir);
    writeFileSync(join(dir,'film.mkv'),'changed');
    await assert.rejects(q.queueApproved(dir,job,valid));
    assert.deepEqual(await q.resume(base,job),[]);
});

test('Exklusive Erstanlage, Bereinigung bei Fehler und unveränderliche signierte Nutzlast', t => {
    const {dir,file} = fixture(t);
    assert.throws(() => createOutbox(file));
    const patch = t.mock.method(DatabaseSync.prototype,'exec',() => { throw new Error('Testfehler'); });
    assert.throws(() => createOutbox(join(dir,'second.sqlite')));
    patch.mock.restore();
    assert.deepEqual(readdirSync(dir),['outbox.sqlite']);
    const q = openOutbox(file);
    const id = q.queueDecision(job,none);
    assert.equal(q.queueDecision(job,none),id);
    q.close();
    const db = new DatabaseSync(file);
    try {
        const {payload} = db.prepare('SELECT payload FROM delivery').get();
        for (const secret of [job.reader,job.writer,dir,'PRIVATE KEY']) assert.ok(!payload.includes(secret));
        assert.ok(JSON.parse(payload).signature);
    } finally { db.close(); }
});

test('Verlorene Antwort löst automatisch Lesekontrolle aus, keine zweite Übernahme',async t => {
    const {dir,open} = fixture(t);
    const q = open();
    const calls = [];
    let receipt;
    t.mock.method(globalThis,'fetch',async (_,opts) => {
        calls.push(opts.method);
        if (opts.body) {
            const vtt = 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nGuten Morgen!\n';
            receipt = {...answer(opts.body),sha256:hash(text),vtt,vttHash:hash(vtt),cueCount:1};
            throw new Error('Antwort unterbrochen');
        }
        return Response.json(receipt);
    });
    const result = await q.release(dir,job,review(dir),base);
    assert.equal(result.state,'verified');
    assert.equal(result.attempts,2);
    assert.deepEqual(await q.resume(base,job),[]);
    assert.deepEqual(calls,['POST','GET']);
});

test('Falscher Text trotz dazu passender Prüfsumme, Wartezeit und feste Versuchsgrenze',async t => {
    const {dir,open} = fixture(t);
    const q = open();
    let saved;
    const vtt = 'WEBVTT\n\n00:00:00.100 --> 00:00:01.000\nFalsch\n';
    const calls = t.mock.method(globalThis,'fetch',async (_,opts) => {
        if (opts.body) saved = {...answer(opts.body),sha256:hash(text),vtt,vttHash:hash(vtt),cueCount:1};
        return Response.json(saved);
    });
    const id = await q.queueApproved(dir,job,review(dir));
    assert.equal((await q.deliver(id,base,job)).state,'pending');
    assert.equal((await q.deliver(id,base,job)).attempts,1);
    const now = Date.now();
    let elapsed = 0;
    t.mock.method(Date,'now',() => now + elapsed);
    for (let i=0; i<6; i++) {
        elapsed += 600000;
        await q.deliver(id,base,job);
    }
    assert.equal(calls.mock.callCount(),7);
    assert.equal(q.status(id).attempts,6);
    assert.equal(q.status(id).state,'review');
});

test('Zugangsausfall erzeugt kein neues POST, unbekannte Operation erlaubt es, Konflikt stoppt',async t => {
    const q = fixture(t).open();
    const id = q.queueDecision(job,none);
    const calls = [];
    t.mock.method(globalThis,'fetch',async (_,opts) => {
        calls.push(opts.method);
        if (calls.length === 1) throw new Error('offline');
        if (opts.method === 'POST') return new Response(null,{status:409});
        return Response.json({error:calls.length === 2 ? 'not_found' : 'operation_unknown'},{status:404});
    });
    await q.deliver(id,base,job);
    assert.equal((await q.retry(id,base,job)).state,'pending');
    assert.equal((await q.retry(id,base,job)).state,'review');
    assert.deepEqual(calls,['POST','GET','GET','POST']);
    assert.deepEqual(await q.resume(base,job),[]);
});

test('Die Wartezeit eines Auftrags blockiert keinen anderen fälligen Auftrag',async t => {
    const q = fixture(t).open();
    const first = q.queueDecision(job,none);
    const other = {...job,expectedPreviousRevision:randomUUID()};
    const second = q.queueDecision(other,approveHandoff(other,'not_required',privateKey));
    const stop = new AbortController();
    const posts = [];
    let receipt;
    t.mock.method(globalThis,'fetch',async (_,opts) => {
        if (opts.body) {
            const id = JSON.parse(opts.body).operationId;
            posts.push(id);
            if (id === first) return new Response(null,{status:503});
            receipt = answer(opts.body,2);
        } else stop.abort();
        return Response.json(receipt);
    });
    const results = await q.resume(base,job,stop.signal);
    assert.deepEqual(posts,[first,second]);
    assert.deepEqual(results.map(r => r.state),['pending','verified']);
});

test('Späte Antwort A darf die bereits bestätigte neuere Fassung B nicht verdrängen',async t => {
    const q = fixture(t).open();
    const a = q.queueDecision(job,none);
    const first = randomUUID();
    const second = randomUUID();
    const next = {...job,expectedPreviousRevision:first};
    const b = q.queueDecision(next,approveHandoff(next,'not_required',privateKey));
    const blocked = Promise.withResolvers();
    const waiting = Promise.withResolvers();
    const receipts = new Map();
    t.mock.method(globalThis,'fetch',async (url, opts) => {
        if (opts.body) {
            const id = JSON.parse(opts.body).operationId;
            receipts.set(id,id === a ? answer(opts.body,1,first) : answer(opts.body,2,second));
            return Response.json({});
        }
        const id = url.split('/').pop();
        if (id === a) { waiting.resolve(); await blocked.promise; }
        return Response.json(receipts.get(id));
    });
    const delayed = q.deliver(a,base,job);
    await waiting.promise;
    const newer = await q.deliver(b,base,next);
    blocked.resolve();
    const older = await delayed;
    assert.equal(newer.state,'verified');
    assert.equal(older.state,'superseded');
    assert.equal(older.receipt.state,'superseded');
    assert.equal(older.receipt.activeRevision,second);
    assert.equal(q.status(b).state,'verified');
});

test('Studio-Entscheidung ohne Text bleibt an den Beleg gebunden, Abgleich sendet niemals erneut',async t => {
    const q = fixture(t).open();
    const evidence = hash('confirmed result');
    const id = q.queueDecision(job,approveHandoff(job,'not_required',privateKey,evidence));
    assert.notEqual(id,q.queueDecision(job,none));
    assert.throws(() => q.assertBinding(id,job,'not_required',hash('wrong')));
    let proof;
    const calls = [];
    t.mock.method(globalThis,'fetch',async (_,opts) => {
        calls.push(opts.method);
        if (opts.body) {
            assert.equal(JSON.parse(opts.body).approvedRevision,evidence);
            proof = answer(opts.body);
        }
        return proof ? Response.json(proof) : Response.json({error:'operation_unknown'},{status:404});
    });
    const viewer = {...job,writer:undefined};
    await assert.rejects(q.recheck(id,base,viewer,'not_required',evidence));
    assert.equal(q.status(id).attempts,0);
    await q.deliver(id,base,job);
    const active = proof;
    proof = undefined;
    await assert.rejects(q.recheck(id,base,viewer,'not_required',evidence));
    assert.equal(q.status(id).receipt.revision,active.revision);
    proof = {...active,catalogVersion:2,activeRevision:randomUUID(),state:'superseded'};
    assert.equal((await q.recheck(id,base,viewer,'not_required',evidence)).state,'superseded');
    proof = active;
    await assert.rejects(q.recheck(id,base,viewer,'not_required',evidence));
    assert.equal(q.status(id).state,'superseded');
    assert.deepEqual(calls,['GET','POST','GET','GET','GET','GET']);
});

test('Harter Abbruch vor und nach Auftrag sowie vor und nach Quittung',async t => {
    for (const stage of ['enqueue','receipt']) for (const phase of ['before','after']) {
        const {file} = fixture(t);
        const child = fork(new URL(import.meta.url),['--crash',file,phase,stage],
            {stdio:['ignore','ignore','inherit','ipc']});
        const exit = once(child,'exit');
        try {
            const [result] = await Promise.race([once(child,'message',{signal:AbortSignal.timeout(10000)}),exit]);
            assert.deepEqual(result,{stage,phase});
        } finally { child.kill(); await exit; }
        const db = new DatabaseSync(file);
        try {
            const rows = db.prepare('SELECT state,attempts FROM delivery').all();
            if (stage === 'enqueue' && phase === 'before') assert.equal(rows.length,0);
            else {
                assert.equal(rows.length,1);
                assert.equal(rows[0].state,stage === 'receipt' && phase === 'after' ? 'verified' : 'pending');
                assert.equal(rows[0].attempts,stage === 'receipt' ? 1 : 0);
            }
        } finally { db.close(); }
        openOutbox(file).close();
    }
});
