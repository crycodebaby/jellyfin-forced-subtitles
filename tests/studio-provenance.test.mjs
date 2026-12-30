// Artificial transcripts and signed protocol fixtures only. No inference,
// HTTP, external processes for recognition, real media or publisher.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { markComplete } from '../subtitle-queue.mjs';
import { digest, sha256 } from '../tools/scene-evidence.mjs';
import { captureTranslation, createModelVerifier, sealTranslationRun } from '../tools/studio-provenance.mjs';
import { openStudio } from '../tools/studio-state.mjs';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const runId = randomUUID(), modelHash = sha256('artificial model bytes');
const model = 'translator:latest';
const endpoint = 'http://127.0.0.1:54321/api/chat';
const yes = { id:1, original:'Oui', language:'fr', status:'foreign', sourceLanguage:'fr', de:'Ja', audit:'ok', start:0,end:200 };
const no = { ...yes, id:2, original:'Non', de:'Nein', start:1200,end:1800 };
const german = { ...yes, original:'Guten Tag', language:'de', sourceLanguage:'de', status:'german', de:'' };
const source = { assetRevision:sha256('artificial source'), audioIndex:1, backend:'ollama', model };
const json = JSON.stringify;
const transport = (input, response=input, changes={}) => {
    const llama = changes.backend === 'llama.cpp';
    const format = {properties:{rows:{minItems:input.length,maxItems:input.length,
        items:{required:['id','sourceLanguage','status','de']}}}};
    const messages = [{role:'system',content:'synthetic only'}, {role:'user', content:json(
        input.map(({id, original, language}) => ({id, original, language}))) }];
    const message = {role:'assistant',content:json({rows:response.map(({id,sourceLanguage,status,de}) =>
        ({id,sourceLanguage,status,de}))})};
    return { ...source, runId, modelHash, local:true, simulated:false, httpStatus:200,
        endpoint:llama?'http://127.0.0.1:8081/v1/chat/completions':endpoint,
        request:json({model,messages,stream:false,...(llama?{response_format:{json_schema:{schema:format}}}:{format})}),
        response:json({model,...(llama?{choices:[{finish_reason:'stop',message}]}:{done:true,done_reason:'stop',message})}),
        ...changes };
};
const capture = (...args) => captureTranslation(transport(...args),privateKey);
const seal = (binding,captures) => sealTranslationRun({binding,captures,runId,modelHash},privateKey);
const verifier = (evidence,options) => createModelVerifier({publicKey,runId,modelHash,endpoint,evidence,...options});
const proof = (binding,captures) => verifier(seal(binding,captures));
const sampleBinding = { ...source, manifest:sha256('completion'), version:5, reviewHash:sha256('review'),
    draftHash:sha256('draft'), activityHash:sha256('activity'), editedTranslations:0 };
sampleBinding.id = digest([source.assetRevision,sampleBinding.manifest]);

test('raw request and response bytes, including whitespace, are bound without retaining text',()=>{
    const call = transport([yes]);
    const one = captureTranslation(call,privateKey);
    const two = captureTranslation({...call,request:Buffer.from(call.request+' '),response:Buffer.from(call.response+'\n')},privateKey);
    assert.notEqual(one.data.requestHash,two.data.requestHash);
    assert.notEqual(one.data.responseHash,two.data.responseHash);
    assert.deepEqual(one.data.links,two.data.links);
    const signed = seal(sampleBinding,[one]);
    const result = verifier(JSON.parse(json(signed)))(sampleBinding,[yes]);
    assert.equal(result.covered,1);
    assert.equal(result.batches,1);
    assert.equal(result.modelHash,modelHash);
    assert.equal(result.requestHash,digest([sha256(call.request)]));
    assert.equal(result.responseHash,digest([sha256(call.response)]));
    assert.doesNotMatch(json(signed),/Oui|synthetic only|"Ja"|BEGIN |messages|content/);
    const changed = structuredClone(signed);
    changed.captures[0].data.responseHash = two.data.responseHash;
    assert.throws(()=>verifier(changed));
    assert.throws(()=>seal(sampleBinding,changed.captures));
    const copy = verifier(signed);
    signed.data.binding.reviewHash = sha256('other');
    assert.doesNotThrow(()=>copy(sampleBinding,[yes]));
    assert.throws(()=>verifier(signed));
});

test('missing origin, mock, cloud, endpoint substitution, missing model pin or unfinished response fail closed',()=>{
    const good = transport([yes]);
    for (const patch of [
        {local:undefined},{local:false},{simulated:true},{simulated:undefined},{httpStatus:503},
        {modelHash:undefined},{modelHash:'0'.repeat(64)},{runId:undefined},{audioIndex:-1},
        {model:'local-fixture'},{model:'cloud'},{remote_model:'remote'},{details:{remote_host:'cloud'}},
        {backend:'mock'},{endpoint:'http://127.0.0.1:11434/api/tags'},{endpoint:'https://example.invalid/'},
        {response:Buffer.from([0xff])},{request:'{"malformed":'},
    ]) assert.throws(()=>captureTranslation({...good,...patch},privateKey));
    const request = JSON.parse(good.request);
    request.format.properties.rows.items.required = 'id,sourceLanguage,status,de';
    assert.throws(()=>captureTranslation({...good,request:json(request)},privateKey));
    assert.throws(()=>captureTranslation({...good,model:':latest',request:good.request.replace(model,':latest'),
        response:good.response.replace(model,':latest')},privateKey));
    for (const patch of [{done:false},{done_reason:'length'},{done_reason:undefined},
        {model:'different'},{simulated:true},{remote_host:'cloud'},{message:{role:'assistant',content:'not JSON'}}]) {
        assert.throws(()=>captureTranslation({...good,response:json({...JSON.parse(good.response),...patch})},privateKey));
    }
    const signed = seal(sampleBinding,[capture([yes])]);
    for (const patch of [{modelHash:undefined},{modelHash:sha256('other')},{runId:randomUUID()},
        {publicKey:generateKeyPairSync('ed25519').publicKey},{publicKey:undefined}]) {
        assert.throws(()=>verifier(signed,patch));
    }
});

test('same IDs with exchanged original or translation, duplicates, omitted and reordered rows are rejected',()=>{
    const verify = proof(sampleBinding,[capture([yes]),capture([no])]);
    for (const swap of [{original:'Non'},{de:'Nein'},{language:'de'},{sourceLanguage:'de'},{status:'german'}]) {
        assert.throws(()=>verify(sampleBinding,[{...yes,...swap},no]));
    }
    for (const rows of [[yes],[no,yes],[yes,yes],[yes,no,{...no,id:3,status:'unclear'}]]) {
        assert.throws(()=>verify(sampleBinding,rows));
    }
    assert.throws(()=>proof(sampleBinding,[capture([yes],[{...yes,de:'Nein'}])])(sampleBinding,[yes]));
    assert.throws(()=>proof(sampleBinding,[capture([{...yes,original:'Non'}],[yes])])(sampleBinding,[yes]));
    assert.throws(()=>proof(sampleBinding,[capture([yes]),capture([yes])]));
    assert.throws(()=>capture([yes,no],[no,yes]));
    assert.throws(()=>capture([yes,no],[yes,yes]));
    assert.throws(()=>capture([yes],[{...yes,sourceLanguage:undefined}]));
    assert.throws(()=>capture([]));
    assert.throws(()=>seal(sampleBinding,[]));
    const rows = [{...yes,status:'unclear',mixedAudio:true},{...no,status:'overlap'},
        {...no,id:3,status:'music',musicOnly:true,sourceLanguage:undefined,de:''},
        {...no,id:4,status:'unclear',original:'Schüsse',sourceLanguage:undefined,de:''}];
    assert.equal(verify(sampleBinding,rows).covered,2);
    assert.equal(proof(sampleBinding,[capture([yes,no])])(sampleBinding,rows).batches,1);
    rows[2].musicOnly = false;
    assert.throws(()=>verify(sampleBinding,rows));
});

test('a different capture run, asset, track, model or studio edition cannot inherit proof',()=>{
    for (const patch of [{audioIndex:3},{assetRevision:sha256('other')},{modelHash:sha256('other')},{runId:randomUUID()}]) {
        assert.throws(()=>seal(sampleBinding,[capture([yes],undefined,patch)]));
    }
    const verify = proof(sampleBinding,[capture([yes])]);
    for (const patch of [{version:7},{reviewHash:sha256('different')},{manifest:sha256('other')},
        {draftHash:sha256('other')},{activityHash:sha256('other')},{model:'other'},{id:sha256('other')}]) {
        assert.throws(()=>verify({...sampleBinding,...patch},[yes]));
    }
});

test('llama.cpp uses the complete response, not the reduced worker message',()=>{
    const backend = 'llama.cpp';
    const call = transport([yes],undefined,{backend});
    const binding = {...sampleBinding,backend};
    assert.equal(verifier(seal(binding,[captureTranslation(call,privateKey)]),{endpoint:call.endpoint})(binding,[yes]).covered,1);
    const res = JSON.parse(call.response);
    assert.throws(()=>captureTranslation({...call,response:json(res.choices[0].message)},privateKey));
    res.choices[0].finish_reason = 'length';
    assert.throws(()=>captureTranslation({...call,response:json(res)},privateKey));
});

test('nested simulation or remote indicators cannot be overridden by local metadata',()=>{
    for (const [change,backend='ollama'] of [
        [({response})=>{ response.message.simulated = true; }],
        [({request})=>{ request.messages[1].simulated = true; }],
        [({response})=>{ response.details = {local:false}; }],
        [({response})=>{ response.message.details = {remote_host:'cloud'}; }],
        [({response})=>{ response.choices[0].mock = true; },'llama.cpp'],
    ]) {
        const call = transport([yes],undefined,{backend});
        const data = {request:JSON.parse(call.request),response:JSON.parse(call.response)};
        change(data);
        assert.throws(()=>captureTranslation({...call,request:json(data.request),response:json(data.response)},privateKey));
    }
});

test('dynamic Ollama endpoint is literal, pinned by the host and consistent across retries',()=>{
    const url = port => 'http://127.0.0.1:'+port+'/api/chat';
    for (const port of [1,11434,54321,65535]) {
        const endpoint = url(port);
        const signed = seal(sampleBinding,[capture([yes],undefined,{endpoint}),capture([no],undefined,{endpoint})]);
        const verify = verifier(signed,{endpoint});
        assert.equal(verify(sampleBinding,[yes,no]).endpointHash,sha256(endpoint));
        assert.throws(()=>verifier(signed,{endpoint:undefined}));
        assert.throws(()=>verifier(signed,{endpoint:url(32599)}));
    }
    assert.throws(()=>seal(sampleBinding,[capture([yes]),capture([no],undefined,{endpoint:url(39280)})]));
    for (const bad of [0,65536,'-1','01','', '5.2','1e2','80@remote.invalid:80']) {
        assert.throws(()=>capture([yes],undefined,{endpoint:url(bad)}));
    }
    for (const bad of ['localhost','127.1','[::1]','2130706433','127.0.0.2','0.0.0.0','alias@127.0.0.1','127.0.0.1.invalid']) {
        assert.throws(()=>capture([yes],undefined,{endpoint:endpoint.replace('127.0.0.1',bad)}));
    }
    for (const bad of [endpoint+'/',endpoint+'?a=1',endpoint+'#data',endpoint+'\n',endpoint.replace('/api/','/a/../api/'),
        endpoint.replace('http:','https:'),endpoint.replace('api/chat','v1/chat/completions')]) {
        assert.throws(()=>capture([yes],undefined,{endpoint:bad}));
    }
});

const observe = async () => Array.from({length:5},(_,i)=>({start:i*480,end:(i+1)*480,speech:0.93,music:0.01}));
const cmd = (job, action, patch={}) => ({action,id:job.id,version:job.version,...patch});
const edit = (job, patch) => cmd(job,'edit',{rowId:1,start:0,end:1000,include:true,de:'Ja',...patch});
const approve = job => cmd(job,'approve',{confirmed:true});
const current = async s => (await s.execute({action:'list'})).jobs[0];

async function prepare(t,{row=yes, film={},draftVersion}={}) {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()),'studio-origin-'));
    const folder = join(dir,'batch'), path = join(dir,'sample.mp4'), base = join(dir,'studio');
    let s;
    t.after(()=>{
        s?.close();
        rmSync(dir,{recursive:true,force:true,maxRetries:4});
    });
    mkdirSync(folder);
    const save = (name,data)=>writeFileSync(join(folder,name),typeof data==='string'?data:json(data));
    writeFileSync(path,'artificial source');
    const {size,mtimeMs} = statSync(path);
    save('film.json',{source:{path,size,mtimeMs,durationMs:2400,audioStreamIndex:1},model,backend:'ollama',...film});
    save('review.json',[row]);
    save('Transkript.txt','synthetic');
    save('Pruefliste.tsv','synthetic');
    if (row.status === 'foreign') save('Entwurf.de.forced.srt','1\n00:00:00,000 --> 00:00:01,000\nJa');
    markComplete(folder,row.status==='foreign');
    s = openStudio(base,observe,{draftVersion});
    const run = async action => (await s.execute(action)).jobs[0];
    const add = () => run({action:'import',folder});
    const analyzed = await run(cmd(await add(),'analyze'));
    const job = analyzed.phase==='checked' ? analyzed : await run(edit(analyzed));
    const verify = async (target=job) => {
        const binding = await s.modelBinding(target);
        return s.verifyModelRun(target,proof(binding,[capture([row])]));
    };
    return {get s(){return s;},job,base,folder,save,run,add,verify,
        reopen(change) {
            s.close(); s = null;
            if (change) {
                const db = new DatabaseSync(join(base,'studio.sqlite'));
                try {
                    const state = JSON.parse(db.prepare('SELECT state FROM jobs').get().state);
                    change(state);
                    db.prepare('UPDATE jobs SET state=?,checksum=?').run(json(state),digest(state));
                } finally { db.close(); }
            }
            s = openStudio(base,observe);
        }};
}

test('verified receipt survives reopen, is private and is bound to the reviewed edition',async t=>{
    const f = await prepare(t);
    const binding = await f.s.modelBinding(f.job);
    assert.equal(binding.reviewHash,digest(f.job.rows));
    assert.equal(binding.manifest,sha256(readFileSync(join(f.folder,'completion.json'))));
    assert.equal(f.s.modelReceipt(f.job),null);
    const verified = await f.verify();
    assert.equal(verified.modelOrigin,'local');
    assert.equal(verified.provenance,'verified');
    assert.equal(verified.phase,'checked');
    const receipt = f.s.modelReceipt(verified);
    assert.equal(receipt.version,f.job.version);
    assert.equal(receipt.bindingHash,digest(binding));
    assert.equal(receipt.editedTranslations,0);
    for (const hash of [receipt.modelHash,receipt.responseHash,receipt.sealHash,receipt.signerHash]) {
        assert.equal(json(verified).includes(hash),false);
    }
    await assert.rejects(f.run(cmd(verified,'modelReceipt')));
    await assert.rejects(f.run(cmd(verified,'modelBinding')));
    f.reopen();
    assert.deepEqual(await current(f.s),verified);
    assert.deepEqual(f.s.modelReceipt(verified),receipt);
    await assert.rejects(f.verify(verified));
    await assert.rejects(f.run(cmd(verified,'approve')));
    const approved = await f.run(approve(verified));
    const folder = join(f.base,readdirSync(f.base).find(n=>n.startsWith('edition-')));
    const release = JSON.parse(readFileSync(join(folder,'Redaktion.json')));
    assert.equal(release.studioModelEvidence,digest(receipt));
    assert.equal(f.s.binding(approved).decision,'publish');
    f.reopen();
    assert.deepEqual(f.s.modelReceipt(approved),receipt);
    assert.equal((await current(f.s)).phase,'approved');
});

test('no track decision binds its own concrete model receipt',async t=>{
    const f = await prepare(t,{row:german});
    const verified = await f.verify();
    const receipt = f.s.modelReceipt(verified);
    const approved = await f.run(approve(verified));
    const state = f.s.binding(approved);
    assert.equal(state.decision,'not_required');
    assert.equal(state.evidence,digest([verified.id,verified.version,verified.rows,digest(receipt)]));
    f.reopen();
    assert.deepEqual(f.s.binding(approved),state);
});

test('edited translation, display time or decision needs a new binding even after restart',async t=>{
    const f = await prepare(t);
    const signed = seal(await f.s.modelBinding(f.job),[capture([yes])]);
    let job = await f.s.verifyModelRun(f.job,verifier(signed));
    for (const patch of [{de:'Jawohl'},{end:1100},{include:false},{}]) {
        job = await f.run(edit(job,patch));
        f.reopen();
        assert.equal((await current(f.s)).modelOrigin,'unverified');
        assert.equal(f.s.modelReceipt(job),null);
        await assert.rejects(f.run(approve(job)));
        await assert.rejects(f.s.verifyModelRun(job,verifier(signed)));
        job = await f.verify(job);
        assert.equal(job.editedTranslations,patch.de ? 1 : 0);
    }
});

test('another window supersedes a pending proof and cancelled work cannot replay the seal',async t=>{
    const f = await prepare(t);
    const signed = seal(await f.s.modelBinding(f.job),[capture([yes])]);
    const other = openStudio(f.base,observe);
    let next;
    try {
        const pending = f.s.verifyModelRun(f.job,verifier(signed));
        next = (await other.execute(edit(f.job,{end:900}))).jobs[0];
        await assert.rejects(pending);
    } finally { other.close(); }
    assert.deepEqual(await current(f.s),next);
    await assert.rejects(f.s.verifyModelRun(next,verifier(signed)));
    const verified = await f.verify(next);
    await f.run(cmd(verified,'cancel'));
    f.reopen();
    const restored = await f.add();
    assert.equal(restored.modelOrigin,'unverified');
    await assert.rejects(f.run(approve(restored)));
    await assert.rejects(f.s.verifyModelRun(restored,verifier(signed)));
});

test('unknown or historical hashes, arbitrary callbacks and simulated workers cannot establish local origin',async t=>{
    const f = await prepare(t);
    const old = input=>({local:true,modelHash,responseHash:sha256('arbitrary'),bindingHash:digest(input)});
    await assert.rejects(f.s.verifyModelRun(f.job,old));
    f.reopen(state=>{ state.modelEvidence=sha256('old proof'); });
    assert.equal((await current(f.s)).provenance,'unverified');
    await assert.rejects(f.run(approve(f.job)));
    const genuineFormat = proof(await f.s.modelBinding(f.job),[capture([yes])]);
    for (const film of [{model:'test:local'},{simulated:true},{backend:'simulated'},{local:false}]) {
        const g = await prepare(t,{film});
        assert.equal(g.job.simulated,true);
        await assert.rejects(g.s.verifyModelRun(g.job,genuineFormat));
        await assert.rejects(g.s.modelBinding(g.job));
    }
    const oldWorker = await prepare(t,{film:{details:{remote_host:'remote'}}});
    assert.equal(oldWorker.job.simulated,true);
    oldWorker.reopen(state=>{ state.simulated=false; });
    await assert.rejects(oldWorker.s.modelBinding(oldWorker.job));
    await assert.rejects(oldWorker.s.verifyModelRun(oldWorker.job,genuineFormat));
    const pilot = await prepare(t,{film:{model:'local-fixture'}});
    const result = await pilot.s.verifyModelRun(pilot.job,old);
    assert.equal(result.modelOrigin,'pilot');
    assert.equal(pilot.s.modelReceipt(result),null);
});

test('changed completion invalidates the proof, identical reimport does not silently reapprove it',async t=>{
    const f = await prepare(t);
    const verified = await f.verify();
    const original = readFileSync(join(f.folder,'completion.json'));
    f.save('completion.json','{}');
    await assert.rejects(f.run(approve(verified)));
    assert.equal((await current(f.s)).phase,'stale');
    writeFileSync(join(f.folder,'completion.json'),original);
    f.reopen();
    const restored = await f.add();
    assert.equal(restored.modelOrigin,'unverified');
    assert.deepEqual(restored.rows,verified.rows);
    await assert.rejects(f.run(approve(restored)));
});

test('restart refuses an incomplete receipt, a different draft and a copied proof even with a recomputed row checksum',async t=>{
    const f = await prepare(t);
    const verified = await f.verify();
    const receipt = f.s.modelReceipt(verified);
    for (const patch of [{requestHash:null},{signerHash:null},{runHash:null},{responseHash:null},{modelHash:null},
        {batches:0},{covered:0},{version:verified.version},{scopeHash:null}]) {
        f.reopen(state=>{ state.modelEvidence={...receipt,...patch}; });
        await assert.rejects(current(f.s));
        await assert.rejects(f.run(approve(verified)));
    }
    f.reopen(state=>{ state.modelEvidence=receipt; state.draftHash=sha256('different'); });
    await assert.rejects(current(f.s));
    const other = await prepare(t);
    await other.verify();
    other.reopen(state=>{state.modelEvidence=receipt;});
    await assert.rejects(current(other.s));
});

test('worker recovery emits one invalid parent and two provable translation requests without network access',async t=>{
    const captures = [];
    const workerEndpoint = 'http://127.0.0.1:11434/api/chat';
    let parents = 0;
    t.mock.method(globalThis,'fetch',async (url,options)=>{
        assert.equal(url,workerEndpoint);
        const request = options.body;
        const inputs = JSON.parse(JSON.parse(request).messages[1].content);
        const rows = inputs.length > 1 ? [] : inputs.map(({id})=>({
            id,sourceLanguage:'fr',status:'foreign',de:id===1?'Ja':'Nein'
        }));
        const response = json({model,done:true,done_reason:'stop',message:{role:'assistant',content:json({rows})}});
        const event = {...source,runId,modelHash,local:true,simulated:false,httpStatus:200,endpoint:url,request,response};
        if (inputs.length > 1) {
            parents++;
            assert.throws(()=>captureTranslation(event,privateKey));
        } else captures.push(captureTranslation(event,privateKey));
        return new Response(response);
    });
    const restore = {JFS_TRANSLATION_MODEL:process.env.JFS_TRANSLATION_MODEL,JFS_LLAMA_PORT:process.env.JFS_LLAMA_PORT};
    try {
        process.env.JFS_TRANSLATION_MODEL=model;
        delete process.env.JFS_LLAMA_PORT;
        const {recoverTranslations,assembleReview} = await import('../subtitle-queue.mjs?studio-split-fixture');
        const cues = [yes,no].map(({id,original,language,start,end})=>({id,original,language,start,end}));
        const translations = await recoverTranslations(cues,()=>{});
        assert.equal(parents,1);
        assert.equal(captures.length,2);
        const review = translations.map((row,i)=>assembleReview(cues[i],row));
        const verify = parts => verifier(seal(sampleBinding,parts),{endpoint:workerEndpoint})(sampleBinding,review);
        assert.equal(verify(captures).covered,2);
        assert.throws(()=>verify(captures.slice(0,1)));
    } finally {
        for (const [k,v] of Object.entries(restore)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
});

test('unversioned jobs retain their decisions and receipt while new imports expose the same retry conflict',async t=>{
    const row = {...german,autoLanguage:'fr',languageRetry:true};
    const old = await prepare(t,{row,draftVersion:'baseline'});
    assert.equal(old.job.total,0);
    const oldBinding = await old.s.modelBinding(old.job);
    const verified = await old.verify();
    const receipt = old.s.modelReceipt(verified);
    old.reopen(state=>{delete state.draftVersion;});
    assert.deepEqual(await old.add(),verified);
    assert.deepEqual(old.s.modelReceipt(verified),receipt);
    const approved = await old.run(approve(verified));
    const bound = old.s.binding(approved);
    old.reopen();
    assert.deepEqual(old.s.binding(await old.add()),bound);

    const other = join(old.base,'separate-studio');
    let fresh = openStudio(other,observe);
    try {
        const ready = (await fresh.execute({action:'import',folder:old.folder})).jobs[0];
        assert.equal(ready.id,old.job.id);
        fresh.close();
        fresh = openStudio(other,observe,{draftVersion:'baseline'});
        const held = (await fresh.execute(cmd(ready,'analyze'))).jobs[0];
        assert.equal(held.phase,'review');
        assert.equal(held.total,1);
        assert.equal(held.rows[0].include,false);
        assert.match(held.rows[0].reason,/Sprachhinweis/);
        fresh.close();
        fresh = openStudio(other,observe);
        assert.deepEqual(await current(fresh),held);
        await assert.rejects(fresh.execute(approve(held)));
        const checked = (await fresh.execute(edit(held,{include:false,de:'',end:200}))).jobs[0];
        await assert.rejects(fresh.execute(approve(checked)));
        const binding = await fresh.modelBinding(checked);
        assert.notEqual(binding.draftHash,oldBinding.draftHash);
        const confirmed = await fresh.verifyModelRun(checked,proof(binding,[capture([row])]));
        const final = (await fresh.execute(approve(confirmed))).jobs[0];
        assert.equal(fresh.binding(final).decision,'not_required');
        assert.notEqual(fresh.binding(final).evidence,bound.evidence);
    } finally {fresh.close();}
});

for (const version of ['dialog-v1','dialog-v2']) test('older clients cannot finish a paused '+version+' analysis with another version',async t=>{
    const f = await prepare(t);
    const other = join(f.base,'other');
    let studio = openStudio(other,observe,{draftVersion:version});
    const old = new DatabaseSync(join(other,'studio.sqlite'));
    try {
        old.exec('PRAGMA trusted_schema=OFF');
        const ready = (await studio.execute({action:'import',folder:f.folder})).jobs[0];
        const from = (phase,patch={}) => {
            const state = JSON.parse(old.prepare('SELECT state FROM jobs').get().state);
            state.version++;
            state.phase = phase;
            Object.assign(state,patch);
            old.prepare('UPDATE jobs SET state=?,version=?,checksum=? WHERE id=?')
                .run(json(state),state.version,digest(state),ready.id);
        };
        from('analyzing');
        assert.throws(()=>from('checked'),/dialog analysis required/);
        assert.throws(()=>from('review'),/dialog analysis required/);
        const wrong = version === 'dialog-v2' ? 'dialog-v1' : 'dialog-v2';
        assert.throws(()=>from('review',{analyzedVersion:wrong}),/dialog analysis required/);
        assert.throws(()=>from('checked',{draftVersion:wrong,analyzedVersion:wrong}),/dialog analysis required/);
        const paused = await current(studio);
        assert.equal(paused.phase,'paused');
        studio.close();
        studio = openStudio(other,observe,{draftVersion:'baseline'});
        const result = (await studio.execute(cmd(paused,'analyze'))).jobs[0];
        assert.equal(result.phase,'review');
        assert.equal(JSON.parse(old.prepare('SELECT state FROM jobs').get().state).analyzedVersion,version);
    } finally { old.close(); studio.close(); }
});

test('optional switch filter survives restart without changing a bound row or confirming an exclusion', async t=>{
    const f = await prepare(t,{row:{...german,original:'Ça va ? Jetzt komm.'},draftVersion:'dialog-v1'});
    assert.deepEqual(f.job.switchCandidates,[1]);
    assert.equal(f.job.total,0);
    assert.equal(f.job.rows[0].requiresDecision,false);
    const verified = await f.verify(), receipt = f.s.modelReceipt(verified);
    f.reopen();
    assert.deepEqual(await f.add(),verified);
    assert.deepEqual(f.s.modelReceipt(verified),receipt);
    assert.equal(receipt.reviewHash,digest(verified.rows));
    await assert.rejects(f.run(cmd(verified,'approve')));
    const edited = await f.run(edit(verified,{include:true,de:'Alles gut?'}));
    assert.deepEqual(edited.switchCandidates,[]);
    assert.equal(edited.total,1);
    assert.equal(f.s.modelReceipt(edited),null);
    f.reopen();
    assert.deepEqual(await current(f.s),edited);
    await assert.rejects(f.run(approve(edited)));
    await assert.rejects(f.run(edit(verified)));
    const excluded = await f.run(edit(edited,{include:false,de:'',end:200}));
    f.reopen();
    assert.deepEqual(await current(f.s),excluded);
    assert.deepEqual(excluded.switchCandidates,[]);
    assert.equal(excluded.rows[0].requiresDecision,true);
});

test('same manifest keeps its v1 binding after reimport and changes only in a separate v2 studio',async t=>{
    const row = {...yes,original:'Pas encore.',de:'Nicht mehr.'};
    const old = await prepare(t,{row,draftVersion:'dialog-v1'});
    const oldBinding = await old.s.modelBinding(old.job);
    assert.doesNotMatch(old.job.rows[0].reason,/Zeitbezug/);
    const verified = await old.verify();
    old.reopen();
    assert.deepEqual(await old.add(),verified);
    const other = openStudio(join(old.base,'v2'),observe);
    try {
        const ready = (await other.execute({action:'import',folder:old.folder})).jobs[0];
        const job = (await other.execute(cmd(ready,'analyze'))).jobs[0];
        assert.equal(job.id,verified.id);
        assert.equal(job.phase,'review');
        assert.equal(job.done,0);
        assert.equal(job.total,1);
        assert.match(job.rows[0].reason,/Zeitbezug/);
        assert.equal(job.rows[0].de,row.de);
        const binding = await other.modelBinding(job);
        assert.notEqual(binding.draftHash,oldBinding.draftHash);
        assert.notEqual(binding.reviewHash,oldBinding.reviewHash);
        await assert.rejects(other.verifyModelRun(job,proof(oldBinding,[capture([row])])));
        await assert.rejects(other.execute(approve(job)));
    } finally { other.close(); }
});

test('a discarded edge cache never rewrites a signed review, changed worker evidence requires a new decision',async t=>{
    const row={...german,original:'Weiter.',end:800};
    const f=await prepare(t,{row});
    const oldBinding=await f.s.modelBinding(f.job);
    const signed=proof(oldBinding,[capture([row])]);
    const verified=await f.s.verifyModelRun(f.job,signed);
    const receipt=f.s.modelReceipt(verified);
    assert.equal(verified.total,0);
    // Clip caches are not among the signed worker artifacts. A later
    // change there cannot authorize silently amending the saved review.
    f.save('clip-0.json',{rows:[{...row,edge:true,mixedAudio:true}]});
    f.reopen();
    assert.deepEqual(await f.add(),verified);
    assert.deepEqual(f.s.modelReceipt(verified),receipt);
    f.save('review.json',[{...row,status:'unclear',mixedAudio:true,reason:'Musik mit möglicher Sprache.'}]);
    markComplete(f.folder,false);
    await assert.rejects(f.run(approve(verified)));
    f.reopen();
    assert.equal((await current(f.s)).phase,'stale');
    const ready=await f.add();
    assert.notEqual(ready.id,verified.id);
    const held=await f.run(cmd(ready,'analyze'));
    assert.equal(held.phase,'review');
    assert.equal(held.total,1);
    assert.equal(held.done,0);
    assert.equal(held.rows[0].include,false);
    assert.notEqual((await f.s.modelBinding(held)).manifest,oldBinding.manifest);
    await assert.rejects(f.s.verifyModelRun(held,signed));
    await assert.rejects(f.run(approve(held)));
    f.reopen();
    assert.deepEqual(await current(f.s),held);
});
