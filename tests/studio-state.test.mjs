import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync, realpathSync, readdirSync, copyFileSync,
    statSync, renameSync } from 'node:fs';
import { fork, spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { loadCheckpoint, markComplete, saveCheckpoint } from '../subtitle-queue.mjs';
import { openStudio } from '../tools/studio-state.mjs';
import { sha256, digest } from '../tools/scene-evidence.mjs';
import { approveHandoff, openOutbox, createOutbox } from '../tools/media-handoff.mjs';

const voice = async () => Array.from({length:5}, (_,i) => ({
    start:i*480,end:(i+1)*480,speech:0.93,music:0.01,
}));
const word = {id:1,start:0,end:200,language:'fr',status:'foreign',audit:'ok',de:'Ja',original:'Oui'};
const second = { ...word, id:2,start:1200,end:1800,status:'unclear',reason:'Konflikt' };
const command = (job, action, patch = {}) => ({id:job.id,version:job.version,action,...patch});
const edit = (job,rowId,include=true,de='Ja') =>
    command(job,'edit',{rowId,include,de,start:rowId===1?0:1200,end:rowId===1?1000:1800});
const approve = job => command(job,'approve',{confirmed:true});
// Explicit test double for the trusted host only. No real model claim.
const attest = async input => ({local:true, responseHash:sha256('response'),modelHash:sha256('model'),bindingHash:digest(input)});
const current = async s => (await s.execute({action:'list'})).jobs[0];

function setup(t, {rows=[word,second],model='local-fixture',observe=voice}={}) {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()),'studio-test-'));
    const folder = join(dir,'worker'), base = join(dir,'studio'), path = join(dir,'sample.mp4');
    mkdirSync(folder);
    const save = (name, data) => writeFileSync(join(folder,name),typeof data==='string'?data:JSON.stringify(data));
    writeFileSync(path,'synthetic');
    const {size,mtimeMs} = statSync(path);
    save('film.json',{source:{path,size,mtimeMs,durationMs:2400,audioStreamIndex:1},model,backend:'ollama'});
    save('review.json',rows);
    save('Transkript.txt','synthetic');
    save('Pruefliste.tsv','synthetic');
    const direct = rows.some(r => r.status === 'foreign');
    if (direct) save('Entwurf.de.forced.srt','1\n00:00:00,000 --> 00:00:01,000\nJa');
    markComplete(folder,direct);
    let s = openStudio(base,observe);
    const cleanup = [];
    t.after(() => {
        for (const close of cleanup) close();
        s?.close();
        rmSync(dir,{recursive:true,force:true,maxRetries:4});
    });
    async function run(cmd) {
        const {jobs,selected} = await s.execute(cmd);
        return jobs.find(j=>j.id===selected);
    }
    const add = () => run({action:'import',folder});
    const analyze = async () => run(command(await add(),'analyze'));
    async function checked() {
        let job = await analyze();
        for (const row of job.rows.filter(r=>!r.reviewed)) job = await run(edit(job,row.id,row.id===1));
        assert.equal(job.phase,'checked');
        return job.simulated ? job : s.verifyModelRun(job,attest);
    }
    return {get s(){return s;},dir,folder,path,base,save,run,add,analyze,checked,cleanup,
        reopen() { s.close(); s = null; s = openStudio(base,observe); }};
}

if (process.argv[2] === '--crash') {
    const studio = openStudio(process.argv[3],async()=>{
        process.send('analyzing');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);
    });
    await studio.execute(command(await current(studio),'analyze'));
    throw new Error('Unterbrechung verpasst');
}

test('repeat probes cannot change a saved decision on restart or approve the neighbouring call',async t=>{
    const rows = [
        {...word,start:18500,end:20400,speechConfirmed:true},
        {...word,id:2,start:19710,end:21100,status:'overlap',reason:'Zeitkonflikt',speechConfirmed:true},
    ];
    const observe = async()=>Array.from({length:88},(_,i)=>({
        start:i*480,end:(i+1)*480,speech:.93,music:.02,
    }));
    const f = setup(t,{rows,model:'mock',observe});
    const film = JSON.parse(readFileSync(join(f.folder,'film.json')));
    film.source.durationMs = 42000;
    f.save('film.json',film);
    f.save('Entwurf.de.forced.srt','1\n00:00:18,500 --> 00:00:20,400\nJa');
    markComplete(f.folder,true);
    const probe = join(f.folder,'probe-17450.json'), next = join(f.folder,'probe-18405.json');
    const sample = [{start:19800,end:20100,original:'Oui',language:'fr'}];
    saveCheckpoint(probe,probe,sample);
    const draft = await f.analyze();
    assert.deepEqual(draft.rows.map(r=>r.include),[true,false]);
    const decide = (job,i,include)=>f.run(command(job,'edit',{rowId:i,include,de:'Ja',
        start:rows[i-1].start,end:rows[i-1].end}));
    const first = await decide(draft,1,false);
    assert.equal(first.done,1);
    assert.equal(loadCheckpoint(next,next),null);
    copyFileSync(probe,next);
    assert.equal(loadCheckpoint(next,next),null);
    f.save('probe-17450.json','{');
    assert.equal(loadCheckpoint(probe,probe),null);
    saveCheckpoint(next,next,[]);
    assert.deepEqual(loadCheckpoint(next,next),[]);
    f.reopen();
    assert.deepEqual(await f.add(),first);
    await assert.rejects(decide(draft,2,true));
    saveCheckpoint(probe,probe,[...sample,{...sample[0],start:20600,end:20900}]);
    assert.equal(loadCheckpoint(probe,probe).length,2);
    f.reopen();
    assert.deepEqual(await current(f.s),first);
    const checked = await decide(first,2,true);
    assert.deepEqual(checked.rows.map(r=>r.include),[false,true]);
    assert.equal(checked.phase,'checked');
    f.reopen();
    assert.deepEqual(await f.add(),checked);
    await assert.rejects(f.run(approve(checked)));
});

test('no release without individual decisions, latest revision and explicit confirmation',async t=>{
    const f = setup(t);
    const a = await f.add();
    assert.deepEqual(await f.add(),a);
    const b = await f.run(command(a,'analyze'));
    assert.equal(b.phase,'review');
    assert.equal(b.total,2);
    assert.equal(b.done,0);
    assert.equal(b.rows[0].end,1000);
    assert.equal(b.rows[0].speechEnd,200);
    await assert.rejects(f.run(approve(b)));
    const c = await f.run(edit(b,2,false));
    assert.equal(c.done,1);
    f.reopen();
    assert.deepEqual(await current(f.s),c);
    await assert.rejects(f.run(edit(b,1)));
    await assert.rejects(f.run(edit(c,1,true,'<i></i>')), {validation:true});
    const d = await f.run(edit(c,1));
    await assert.rejects(f.run(command(d,'approve')));
    const e = await f.run(edit(d,1,true,'Doch!'));
    await assert.rejects(f.run(approve(d)));
    assert.equal(e.provenance,'unverified');
    await assert.rejects(f.run(approve(e)));
    await assert.rejects(f.s.verifyModelRun(e,async()=>attest({})));
    await assert.rejects(f.run(command(e,'verifyModelRun')));
    const confirmed = await f.s.verifyModelRun(e,attest);
    const approved = await f.run(approve(confirmed));
    assert.equal(approved.phase,'approved');
    await assert.rejects(f.run(edit(approved,1)));
    assert.equal(f.s.binding(approved).decision,'publish');
    assert.equal(readdirSync(f.folder).some(n=>/Redaktion|Freigabe|Bearbeitet/.test(n)),false);
    assert.equal(JSON.stringify(approved).includes(f.folder),false);
});

test('simulated translation, malformed completion and changed sources fail closed',async t=>{
    const f = setup(t,{model:'test:local'});
    const job = await f.checked();
    assert.equal(job.simulated,true);
    await assert.rejects(f.run(approve(job)));
    await assert.rejects(f.s.verifyModelRun(job,attest));
    f.save('review.json',[]);
    await assert.rejects(f.add());
    const g = setup(t);
    const ready = await g.checked();
    writeFileSync(g.path,'changed');
    await assert.rejects(g.run(approve(ready)));
    assert.equal((await current(g.s)).phase,'stale');
    assert.equal(readdirSync(g.base).some(n=>n.startsWith('edition-')),false);
});

test('identical reimport restores offline or cancelled work without recreating approval',async t=>{
    const f = setup(t);
    const job=await f.checked();
    const hidden=join(f.dir,'offline.mp4');
    renameSync(f.path,hidden);
    await assert.rejects(f.run(approve(job)));
    assert.equal((await current(f.s)).phase,'stale');
    renameSync(hidden,f.path);
    const restored=await f.add();
    assert.equal(restored.phase,'checked');
    assert.deepEqual(restored.rows,job.rows);
    const cancelled=await f.run(command(restored,'cancel'));
    assert.equal(cancelled.phase,'cancelled');
    const resumed=await f.add();
    assert.deepEqual(resumed.rows,restored.rows);
    assert.ok(resumed.version>cancelled.version);
    await assert.rejects(f.run(approve(job)));
});

test('pause and cancellation fence a late result across two open clients',async t=>{
    for (const op of ['pause','cancel']) {
        const entered = Promise.withResolvers(), proceed = Promise.withResolvers();
        const f = setup(t,{observe:async()=>{entered.resolve(); await proceed.promise; return voice();}});
        const work = f.analyze();
        await entered.promise;
        const other = openStudio(f.base,voice);
        try {
            const active = await current(other);
            assert.equal(active.phase,'analyzing');
            const stopped = (await other.execute(command(active,op))).jobs[0];
            assert.equal(stopped.phase,op==='pause'?'paused':'cancelled');
            await assert.rejects(other.execute(command(stopped,'analyze')));
            proceed.resolve();
            assert.deepEqual(await work,stopped);
            if (op==='pause') assert.equal((await f.run(command(stopped,'analyze'))).phase,'review');
            else await assert.rejects(f.run(command(stopped,'analyze')));
        } finally { other.close(); }
    }
});

test('actual process death leaves a resumable state and releases its SQLite lock',{timeout:15000},async t=>{
    const f = setup(t);
    await f.add();
    const child = fork(new URL(import.meta.url),['--crash',f.base],{silent:true,windowsHide:true});
    t.after(()=>{if(child.exitCode===null && !child.killed) child.kill();});
    const exited = once(child,'exit');
    try {
        const [phase] = await once(child,'message',{ signal:AbortSignal.timeout(8000) });
        assert.equal(phase,'analyzing');
    } finally { child.kill(); await exited; }
    f.reopen();
    const paused = await current(f.s);
    assert.equal(paused.phase,'paused');
    assert.equal((await f.run(command(paused,'analyze'))).phase,'review');
});

test('missing database or corrupted review cannot silently start a new studio',async t=>{
    const f = setup(t);
    const a = await f.add();
    const db = new DatabaseSync(join(f.base,'studio.sqlite'));
    db.prepare('UPDATE jobs SET state=? WHERE id=?').run('{}',a.id);
    db.close();
    await assert.rejects(current(f.s));
    const g = setup(t);
    const other = join(g.dir,'broken');
    mkdirSync(other);
    assert.throws(()=>openStudio(other));
    assert.deepEqual(readdirSync(other),[]);
});

test('technical failure is visible and retry is an explicit new attempt',async t=>{
    let n=0;
    const f=setup(t,{observe:async()=>{ if(++n===1) throw Error('technical'); return voice(); }});
    const failed=await f.analyze();
    assert.equal(failed.phase,'failed');
    assert.equal(failed.total,0);
    f.reopen();
    const retry=await f.run(command(failed,'analyze'));
    assert.equal(retry.phase,'review');
    assert.ok(retry.version>failed.version);
});

// Trusted host and local test recipient only. No live model or server.
function connection(t,f,job) {
    const file = join(f.dir,'outbox.sqlite');
    const {privateKey} = generateKeyPairSync('ed25519');
    const proof = f.s.binding(job);
    const target = {schemaVersion:1,rulesVersion:1,editionId:'permanent-edition',
        assetRevision:proof.assetRevision,audioTrackId:sha256(proof.assetRevision + '/1'),
        audioIndex:1,durationMs:2400,language:'de',purpose:'forced',timeBase:'edition-ms',format:'srt'};
    const targetJob = {target,expectedPreviousRevision:null,reader:randomUUID(),writer:randomUUID()};
    const approval = approveHandoff(targetJob,proof.decision,privateKey,proof.evidence);
    createOutbox(file);
    const c = { outbox:openOutbox(file),targetJob,approval,endpoint:'http://127.0.0.1:1' };
    f.cleanup.push(()=>c.outbox.close());
    function restart() {
        c.outbox.close();
        f.reopen();
        c.outbox = openOutbox(file);
        c.targetJob = {...c.targetJob, reader:randomUUID(),writer:randomUUID()};
    }
    return { c, restart, wrong:()=>approveHandoff(targetJob,'publish',privateKey,sha256('wrong')) };
}

function recipient(t, interrupt) {
    const calls = [];
    let receipt;
    t.mock.method(globalThis,'fetch',async (_,req)=>{
        calls.push(req.method);
        if (req.method==='POST') {
            const p=JSON.parse(req.body);
            const vtt = p.decision==='publish'?'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nJa\n':null;
            assert.equal(p.editionId,'permanent-edition');
            receipt = {...p, fingerprint:sha256(req.body),state:'active',activeRevision:'r1',revision:'r1',
                version:1,catalogVersion:1,verifiedAt:new Date().toISOString(),vtt,
                cueCount:vtt?1:0,vttHash:vtt?sha256(vtt):null};
            if (interrupt) await interrupt();
            return Response.json({});
        }
        return Response.json(receipt);
    });
    return calls;
}

test('two durable commits recover one operation, only a verified GET completes delivery', async t=>{
    const f=setup(t);
    const job=await f.run(approve(await f.checked()));
    const {c,restart,wrong}=connection(t,f,job);
    const calls=recipient(t);
    await assert.rejects(f.s.dispatch(job,{...c,approval:wrong()}));
    assert.equal((await current(f.s)).phase,'approved');
    const original=c.outbox.queueApproved;
    let operation;
    c.outbox.queueApproved=async (...args)=>{
        operation=await original(...args);
        throw Error('after outbox commit');
    };
    await assert.rejects(f.s.dispatch(job,c),/after outbox/);
    assert.deepEqual(calls,[]);
    restart();
    const waiting=await current(f.s);
    assert.equal(waiting.phase,'sending');
    await assert.rejects(f.s.dispatch(waiting,{...c,targetJob:{...c.targetJob,
        target:{...c.targetJob.target,editionId:'new-catalog-row'}}}));
    const aborted = AbortSignal.abort();
    const queued=await f.s.dispatch(waiting,{...c,signal:aborted});
    assert.equal(queued.phase,'sending');
    assert.deepEqual(calls,[]);
    restart();
    delete c.approval;
    const complete=await f.s.dispatch(queued,c);
    assert.equal(complete.phase,'verified');
    assert.equal(f.s.binding(complete).operation,operation);
    assert.equal(f.s.binding(complete).receipt.revision,'r1');
    assert.ok(f.s.binding(complete).scope);
    assert.equal(complete.receipt,undefined);
    assert.equal(complete.operation,undefined);
    assert.match(complete.detail,/Zuletzt bestätigt/);
    assert.equal(c.outbox.status(operation).state,'verified');
    assert.deepEqual(calls,['POST','GET']);
    await assert.rejects(f.s.dispatch(queued,c));
    restart();
    assert.equal((await current(f.s)).phase,'verified');
    assert.deepEqual(calls,['POST','GET']);
});

test('one writer during transmission, lost reply after commit reads before retry',async t=>{
    const f=setup(t,{rows:[word]});
    const job=await f.run(approve(await f.checked()));
    const {c,restart}=connection(t,f,job);
    const signal=new AbortController();
    const started=Promise.withResolvers(), proceed=Promise.withResolvers();
    const calls=recipient(t,async()=>{
        started.resolve();
        await proceed.promise;
        signal.abort();
        throw Error('lost');
    });
    const sending=f.s.dispatch(job,{...c,signal:signal.signal});
    await started.promise;
    const concurrent=openStudio(f.base,voice);
    try {
        const active=await current(concurrent);
        await assert.rejects(concurrent.dispatch(active,c),/vorheriger/);
        await assert.rejects(concurrent.execute(command(active,'cancel')));
    } finally {concurrent.close(); proceed.resolve();}
    assert.equal((await sending).phase,'sending');
    restart();
    delete c.approval;
    const result=await f.s.dispatch(await current(f.s),c);
    assert.equal(result.phase,'verified');
    assert.deepEqual(calls,['POST','GET']);
});

test('no track requires its own confirmation, changed source blocks dispatch',async t=>{
    const german={...word,status:'german',language:'de',de:''};
    const f=setup(t,{rows:[german]});
    const empty=await f.checked();
    assert.equal(empty.total,0);
    await assert.rejects(f.run(command(empty,'approve')));
    const approved=await f.run(approve(empty));
    assert.equal(f.s.binding(approved).decision,'not_required');
    const {c}=connection(t,f,approved);
    const calls=recipient(t);
    writeFileSync(f.path,'different bytes');
    await assert.rejects(f.s.dispatch(approved,c));
    assert.equal((await current(f.s)).phase,'stale');
    assert.deepEqual(calls,[]);
});

test('changed studio edition cannot pass MED approval',async t=>{
    const f=setup(t);
    const approved=await f.run(approve(await f.checked()));
    const {c}=connection(t,f,approved);
    const calls=recipient(t);
    const folder=join(f.base,readdirSync(f.base).find(n=>n.startsWith('edition-')));
    writeFileSync(join(folder,'Bearbeitet.de.forced.srt'),'other');
    await assert.rejects(f.s.dispatch(approved,c));
    assert.deepEqual(calls,[]);
});

function silence(t) {
    const f=setup(t,{model:'test:local',rows:[word]});
    const bin=process.env.JFS_FFMPEG_DIR || join(process.env.ProgramFiles, 'Jellyfin', 'Server');
    const made=spawnSync(join(bin,'ffmpeg.exe'),['-nostdin','-v','error','-y',
        '-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','2.4','-c:a','alac',f.path],{windowsHide:true});
    assert.equal(made.status,0);
    const film=JSON.parse(readFileSync(join(f.folder,'film.json')));
    const {size,mtimeMs}=statSync(f.path);
    f.save('film.json',{...film,source:{...film.source,size,mtimeMs,audioStreamIndex:0}});
    markComplete(f.folder,true);
    return f;
}

test('CLI round trip on synthetic silence, including local YAMNet when installed',t=>{
    const f=silence(t);
    const dir=join(f.dir,'cli');
    mkdirSync(dir);
    function run(cmd,code=0) {
        const proc=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','tools/studio-cli.mjs','--test-local'],
            {input:JSON.stringify(cmd), env:{...process.env,STUDIO_TEST_DIR:dir},windowsHide:true,encoding:'utf8',timeout:30000});
        assert.equal(proc.status,code);
        assert.equal(proc.stdout.includes(f.folder),false);
        return JSON.parse(proc.stdout);
    }
    const job=run({action:'import',folder:f.folder}).jobs[0];
    assert.equal(job.simulated,true);
    assert.ok(job.label.startsWith('Ton 0'));
    assert.equal(run({action:'list'}).jobs[0].version,job.version);
    assert.equal(run({action:'dispatch',id:job.id},1).ok,false);
    const next=run(command(job,'analyze')).jobs[0];
    const installed=statSync('tools/music/yamnet.onnx',{throwIfNoEntry:false});
    if (!installed) { assert.equal(next.phase,'failed'); return; }
    assert.equal(next.phase,'review');
    assert.equal(next.rows[0].include,false);
    assert.equal(next.rows[0].flagged,true);
    assert.equal(run(edit(next,1,true,'<b></b>'),1).validation,true);
    const held=run(edit(next,1,false)).jobs[0];
    assert.equal(held.phase,'checked');
    assert.equal(run(approve(held),1).ok,false);
    assert.equal(run({action:'list'}).jobs[0].provenance,'simulated');
});

test('no-track approval binds the studio evidence and the exact durable edition ID',async t=>{
    const f=setup(t,{rows:[{...word,status:'german',language:'de',de:''}]});
    const job=await f.run(approve(await f.checked()));
    const {c}=connection(t,f,job);
    const calls=recipient(t);
    const {privateKey}=generateKeyPairSync('ed25519');
    for (const approval of [
        approveHandoff(c.targetJob,'not_required',privateKey),
        approveHandoff(c.targetJob,'not_required',privateKey,sha256('wrong'))
    ]) await assert.rejects(f.s.dispatch(job,{...c,approval}));
    assert.deepEqual(calls,[]);
    const complete=await f.s.dispatch(job,c);
    assert.deepEqual(calls,['POST','GET']);
    assert.equal(complete.phase,'verified');
    assert.equal(f.s.binding(complete).receipt.revision,'r1');
});

test('a recipient conflict stays unverified and exposes the operation only to the host', async t=>{
    const f=setup(t);
    const job=await f.run(approve(await f.checked()));
    const {c}=connection(t,f,job);
    t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:409}));
    const held=await f.s.dispatch(job,c);
    assert.equal(held.phase,'deliveryReview');
    assert.equal(held.operation,undefined);
    assert.ok(f.s.binding(held).operation);
    assert.equal(f.s.binding(held).receipt,null);
    assert.equal(f.s.binding(held).evidence,c.approval.approvedRevision);
});

test('uncertain exclusions require a human decision even when the worker emitted no subtitle', async t=>{
    const f=setup(t,{rows:[
        {...word,status:'german',language:'und',de:''},
        {...second,status:'music',reason:'',de:'',mixedAudio:true},
    ]});
    const job=await f.analyze();
    assert.equal(job.phase,'review');
    assert.equal(job.total,2);
    assert.ok(job.rows.every(r=>r.flagged && r.reason && !r.include && !r.reviewed));
    await assert.rejects(f.run(approve(job)));
});

test('WPF and the real CLI reopen the same private SQLite decisions without a visible window',t=>{
    const f=silence(t);
    const dir=join(f.dir,'desktop');
    mkdirSync(join(dir,'tools'),{recursive:true});
    copyFileSync('Whisper-Studio.ps1',join(dir,'Whisper-Studio.ps1'));
    // Only the database directory is redirected. Run the actual CLI and WPF handlers.
    const entry=JSON.stringify(new URL('../tools/studio-cli.mjs',import.meta.url).href);
    writeFileSync(join(dir,'tools','studio-cli.mjs'),"process.argv.push('--test-local'); await import("+entry+");");
    writeFileSync(join(dir,'exercise.ps1'),String.raw`
$ErrorActionPreference = 'Stop'
. ./Whisper-Studio.ps1
function Invoke-Click($b) {
    if (!$b.IsEnabled -or $b.Visibility -ne 'Visible') { throw 'Button unavailable' }
    $b.RaiseEvent([System.Windows.RoutedEventArgs]::new([System.Windows.Controls.Button]::ClickEvent))
}
function Wait-Result {
    $deadline=[datetime]::UtcNow.AddSeconds(12)
    while ($state.requests.Count -and [datetime]::UtcNow -lt $deadline) {
        Receive-StudioRequests
        Start-Sleep -Milliseconds 20
    }
    if ($state.requests.Count -or !$state.available) { throw 'No valid response' }
}
Show-WhisperStudio -Verify {
    Send-StudioRequest @{action='import';folder=$env:STUDIO_FIXTURE}
    Wait-Result
    if ($state.job.phase -ne 'ready' -or $window.IsVisible) { throw 'Import' }
    Invoke-Click $views.Primary
    Wait-Result
    if ($env:STUDIO_NO_MODEL -eq 'yes') {
        if ($state.job.phase -ne 'failed') { throw 'Missing model' }
        return
    }
    if ($state.job.phase -ne 'review' -or $views.Include.IsChecked) { throw 'Review' }
    Invoke-Click $views.Primary
    Wait-Result
    if ($state.job.phase -ne 'checked' -or $views.Primary.IsEnabled) { throw 'Review saved' }
}
Show-WhisperStudio -Verify {
    Send-StudioRequest @{action='list'}
    Wait-Result
    if ($env:STUDIO_NO_MODEL -ne 'yes' -and ($state.job.phase -ne 'checked' -or $state.job.done -ne 1 -or
        $views.Primary.IsEnabled -or !$state.job.simulated)) { throw 'Reopen' }
}
`);
    const test=spawnSync('pwsh',['-NoProfile','-STA','-File','exercise.ps1'],{cwd:dir,windowsHide:true,timeout:50000,
        encoding:'utf8',env:{...process.env,STUDIO_TEST_DIR:dir,STUDIO_FIXTURE:f.folder,
            STUDIO_NO_MODEL:statSync('tools/music/yamnet.onnx',{throwIfNoEntry:false})?'no':'yes'}});
    assert.equal(test.status,0,test.stderr.replaceAll(f.dir,'[local]'));
});

test('optional switch decision crosses WPF, test-only CLI and SQLite with stubbed activity', {
    skip:process.platform!=='win32',
},async t=>{
    const row = {...word,end:2400,language:'de',sourceLanguage:'de',status:'german',original:'Jetzt. Ça va ?',de:''};
    const neighbor = {...row,id:2,start:1200,end:1800,original:'Hier entlang.'};
    const f = setup(t,{rows:[row,neighbor],model:'mock',observe:voice});
    const before = await f.analyze(); // artificial in-memory cells only
    assert.deepEqual(before.switchCandidates,[1]);
    assert.equal(before.total,0);
    assert.equal(before.phase,'checked');
    const dir = join(f.dir,'optional');
    mkdirSync(join(dir,'tools'),{recursive:true});
    copyFileSync('Whisper-Studio.ps1',join(dir,'Whisper-Studio.ps1'));
    const entry = JSON.stringify(new URL('../tools/studio-cli.mjs',import.meta.url).href);
    writeFileSync(join(dir,'tools','studio-cli.mjs'),"process.argv.push('--test-local'); await import("+entry+");");
    writeFileSync(join(dir,'optional.ps1'),String.raw`
$ErrorActionPreference = 'Stop'
. ./Whisper-Studio.ps1
function Wait-StudioDecision {
    $deadline = [datetime]::UtcNow.AddSeconds(10)
    while ($state.requests.Count -and [datetime]::UtcNow -lt $deadline) {
        Receive-StudioRequests
        Start-Sleep -Milliseconds 20
    }
    if ($state.requests.Count -or !$state.available -or $state.job.phase -ne 'checked') { throw 'No verified response' }
}
Show-WhisperStudio -Verify {
    Send-StudioRequest @{action='list'}
    Wait-StudioDecision
    if ($window.IsVisible -or $views.Filter.Items[3].Visibility -ne 'Visible') { throw 'Filter missing' }
    $views.Filter.SelectedIndex = 3
    if ($state.items.Count -ne 1 -or $views.Overlap.Visibility -ne 'Visible' -or
        $views.OverlapText.Text -notmatch 'Hier entlang' -or $views.OverlapText.Text -notmatch '00:00:01,200') { throw 'Filtered context missing' }
    $views.Overlap.IsExpanded = $true
    if ($views.Include.IsChecked -or $state.row.id -ne 1 -or $views.Primary.Content -ne 'Auslassung bestätigen' -or
        !$views.Primary.IsEnabled -or $state.dirty) { throw 'No explicit decision' }
    $views.Primary.RaiseEvent([System.Windows.RoutedEventArgs]::new([System.Windows.Controls.Button]::ClickEvent))
    Wait-StudioDecision
}
Show-WhisperStudio -Verify {
    Send-StudioRequest @{action='list'}
    Wait-StudioDecision
    if ($views.Filter.Items[3].Visibility -ne 'Collapsed' -or $views.Primary.IsEnabled -or
        $views.Decision.Text -ne 'Geprüft' -or $views.Include.IsChecked) { throw 'Reopen' }
    if ($views.Overlap.IsExpanded -or $views.OverlapText.Text -notmatch 'Hier entlang') { throw 'Lost context after reopen' }
    Show-StudioRow 1
    if ($views.OverlapText.Text -notmatch 'Ça va' -or $state.dirty) { throw 'Reverse context missing' }
}
`);
    const processResult = spawnSync('pwsh',['-NoProfile','-STA','-File','optional.ps1'],{
        cwd:dir,env:{...process.env,STUDIO_TEST_DIR:f.dir},windowsHide:true,timeout:40000,encoding:'utf8',
    });
    assert.equal(processResult.status,0,processResult.stderr);
    f.reopen();
    const after = await current(f.s);
    assert.equal(after.version,before.version+1);
    assert.equal(after.total,1);
    assert.equal(after.done,1);
    assert.deepEqual(after.switchCandidates,[]);
    assert.deepEqual(after.rows,[{...before.rows[0],requiresDecision:true},before.rows[1]]);
    await assert.rejects(f.run(approve(after)));
});

test('new edge evidence invalidates an unsent no-track approval after a restart',async t=>{
    const row={...word,language:'de',original:'Weiter.',status:'german',de:''};
    const f=setup(t,{rows:[row]});
    const approved=await f.run(approve(await f.checked()));
    const {c,restart}=connection(t,f,approved);
    const calls=recipient(t);
    const original=f.s.binding(approved);
    assert.equal(original.decision,'not_required');
    f.save('review.json',[{...row,status:'unclear',mixedAudio:true,reason:'Musik mit möglicher Sprache.'}]);
    markComplete(f.folder,false);
    restart();
    await assert.rejects(f.s.dispatch(await current(f.s),c));
    assert.equal((await current(f.s)).phase,'stale');
    assert.deepEqual(calls,[]);
    const held=await f.analyze();
    assert.notEqual(held.id,approved.id);
    assert.equal(held.phase,'review');
    assert.equal(held.done,0);
    assert.equal(held.total,1);
    const corrected=await f.run(edit(held,1,false,''));
    const verified=await f.s.verifyModelRun(corrected,attest);
    const fresh=await f.run(approve(verified));
    assert.equal(f.s.binding(fresh).decision,'not_required');
    assert.notEqual(f.s.binding(fresh).evidence,original.evidence);
    restart();
    await assert.rejects(f.s.dispatch(await current(f.s),c));
    assert.equal((await current(f.s)).phase,'approved');
    assert.deepEqual(calls,[]);
});
