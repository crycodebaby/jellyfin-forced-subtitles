import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync, readFileSync, copyFileSync, existsSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

function fixture(t) {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-test-auto-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    const media = join(dir, 'Filme Ä');
    const queue = join(dir, 'runs', 'queue');
    const auto = join(dir, 'runs', 'auto');
    for (const folder of [media, queue, auto]) mkdirSync(folder, { recursive: true });
    copyFileSync(new URL('../auto.mjs', import.meta.url), join(dir, 'auto.mjs'));
    copyFileSync(new URL('../subtitle-queue.mjs', import.meta.url), join(dir, 'subtitle-queue.mjs'));
    const env = { ...process.env, JFS_MIN_FREE_GB: '1', JFS_LLAMA_PORT: '', JFS_TRANSLATION_MODEL: 'test:local' };
    const cli = (args, ok = true) => {
        const run = spawnSync(process.execPath, ['auto.mjs', ...args], { cwd: dir, env, encoding: 'utf8', timeout: 120000 });
        assert.ifError(run.error);
        assert.equal(run.status, ok ? 0 : 1, run.stderr || run.stdout);
        return ok ? JSON.parse(run.stdout || 'null') : run.stderr;
    };
    return { dir, media, auto, queue, cli, env };
}

test('preview inventories 1001 movies without touching prior status or following junctions', t => {
    const { dir, media, auto, cli } = fixture(t);
    const status = join(auto, 'status.json');
    writeFileSync(status, 'prior');
    for (let i = 0; i < 1001; i++) writeFileSync(join(media, 'Film' + i + '.mkv'), 'movie');
    for (const name of ['extras', 'Windows', '.secret', '$RECYCLE.BIN', 'node_modules']) {
        mkdirSync(join(media, name));
        writeFileSync(join(media, name, 'skip.mp4'), 'extras');
    }
    writeFileSync(join(media, 'Film1.de.forced.srt'), 'existing');
    writeFileSync(join(media, 'Film1-trailer.mp4'), 'trailer');
    writeFileSync(join(dir, 'outside.mkv'), 'outside');
    symlinkSync(dir, join(media, 'loop'), 'junction');
    const result = cli(['run', media, '--dry-run']);
    assert.equal(result.total, 1001);
    assert.equal(result.skipped, 1);
    assert.equal(result.pending, 1000);
    assert.equal(result.scanComplete, true);
    assert.equal(result.scannedFolders, 1);
    assert.equal(result.items[2].path, join(media, 'Film2.mkv'));
    assert.equal(result.issueCount, 0);
    assert.equal(readFileSync(status, 'utf8'), 'prior');
    cli(['run', join(media, 'loop'), '--dry-run'], false);
    cli(['run', '.', '--dry-run'], false);
});

test('real preflight reports missing model before dispatch and releases the lock', t => {
    const { dir, media, auto, cli } = fixture(t);
    copyFileSync(new URL('../doctor.mjs', import.meta.url), join(dir, 'doctor.mjs'));
    writeFileSync(join(media, 'Film.mkv'), 'movie');
    assert.match(cli(['run', media], false), /ggml-large-v3-turbo-q5_0/);
    const result = cli(['status']);
    assert.equal(result.running, false);
    assert.equal(result.phase, 'Fehler');
    assert.match(result.error, /ggml-large-v3-turbo-q5_0/);
    assert.equal(existsSync(join(auto, 'auto.lock')), false);
    assert.equal(existsSync(join(auto, 'batch.json')), false);
});

test('bad ledger, insufficient storage and ambiguous sidecars never start a worker', t => {
    const { media, auto, queue, cli, env } = fixture(t);
    const job = ['run', media];
    writeFileSync(join(media, 'Demo.mkv'), 'demo');
    writeFileSync(join(queue, 'library-ledger.json'), '{');
    cli(job, false);
    assert.equal(existsSync(join(auto, 'auto.lock')), false);
    writeFileSync(join(queue, 'library-ledger.json'), '{}');
    env.JFS_MIN_FREE_GB = '999999999';
    assert.match(cli(job, false), /Speicher/);
    writeFileSync(join(media, 'Demo.mp4'), 'other');
    cli(job, false);
    assert.equal(cli(['status']).failed, 2);
    assert.equal(existsSync(join(auto, 'batch.json')), false);
});

test('a concurrent run cannot steal the lock and stop retains unfinished work', async t => {
    const { dir, media, auto, cli, env } = fixture(t);
    writeFileSync(join(media, 'Demo.mkv'), 'demo');
    writeFileSync(join(dir, 'doctor.mjs'), '');
    writeFileSync(join(dir, 'subtitle-queue.mjs'), `
        import { existsSync, readFileSync, writeFileSync } from 'node:fs';
        import { setTimeout as wait } from 'node:timers/promises';
        export const isComplete = () => false;
        if (process.argv[2] === 'analyze') {
            const items = JSON.parse(readFileSync(process.argv[3]));
            const status = process.argv[4];
            for (let i = 0; i < 250 && !existsSync(status + '.stop'); i++) await wait(50);
            items[0].phase = 'Unterbrochen';
            writeFileSync(status, JSON.stringify({ items, stopped: true, running: false }));
        }`);
    const args = ['run',media];
    const child = spawn(process.execPath, ['auto.mjs', ...args], { cwd: dir, env, windowsHide: true });
    const close = once(child, 'close');
    try {
        for (let n = 0; n < 100 && !existsSync(join(auto, 'batch.json')); n++) await sleep(50);
        const running = cli(['status']);
        assert.equal(running.running, true);
        assert.equal(running.ownerPid, child.pid);
        assert.match(running.runId, /^[a-f0-9-]{36}$/);
        assert.match(cli(args, false), /bereits/);
        assert.match(cli(['stop', 'stale-id'], false), /nicht mehr aktiv/);
        assert.equal(existsSync(join(auto, 'status.json.stop')), false);
        cli(['stop', running.runId]);
        assert.equal((await close)[0], 0);
        const state = cli(['status']);
        assert.equal(state.stopped, true);
        assert.equal(state.running, false);
        assert.equal(state.current, null);
        assert.equal(state.pending, 1);
        assert.equal(state.stopRequested, false);
        assert.equal(state.items[0].phase, 'Unterbrochen');
        assert.equal(existsSync(join(auto,'auto.lock')), false);
    } finally { if (child.exitCode === null) child.kill(); }
});

test('resume requires a matching film, model and intact review artifacts', async t => {
    const { media, queue, cli, env } = fixture(t);
    const { markComplete } = await import(pathToFileURL(join(queue, '..', '..', 'subtitle-queue.mjs')).href);
    const { statSync } = await import('node:fs');
    const path = join(media, 'Film.mkv');
    const folder = join(queue, '0123456789abcdef');
    mkdirSync(folder);
    writeFileSync(path, 'film');
    const { size, mtimeMs, dev, ino } = statSync(path);
    env.JFS_TRANSLATION_MODEL = 'local-model';
    writeFileSync(join(folder, 'film.json'), JSON.stringify({ source: { path, size, mtimeMs, dev, ino }, model: 'local-model' }));
    for (const name of ['review.json', 'Transkript.txt', 'Pruefliste.tsv']) writeFileSync(join(folder,name),'[]');
    markComplete(folder, false);
    writeFileSync(join(queue,'library-ledger.json'), JSON.stringify({
        [path.toLowerCase()]: { path, folder, phase: 'Keine Vorschläge', percent: 100 }
    }));
    assert.equal(cli(['run', media]).completed, 1);
    env.JFS_LLAMA_PORT = '11509';
    assert.equal(cli(['run', media, '--dry-run']).completed, 0, 'backend switch invalidates an Ollama review');
    writeFileSync(join(folder, 'film.json'), JSON.stringify({ source: { path, size, mtimeMs, dev, ino },
        model: 'local-model', backend: 'llama.cpp' }));
    markComplete(folder, false);
    assert.equal(cli(['run', media, '--dry-run']).completed, 1);
    env.JFS_LLAMA_PORT = '';
    assert.equal(cli(['run', media, '--dry-run']).completed, 0, 'Ollama cannot reuse a llama.cpp review');
    env.JFS_LLAMA_PORT = '11509';
    env.JFS_TRANSLATION_MODEL = 'different';
    assert.equal(cli(['run',media,'--dry-run']).completed, 0);
    env.JFS_TRANSLATION_MODEL = 'local-model';
    writeFileSync(join(folder, 'Transkript.txt'), 'damaged');
    assert.equal(cli(['run',media,'--dry-run']).completed, 0);
    writeFileSync(join(folder, 'Transkript.txt'), '[]');
    writeFileSync(path, 'longer film');
    assert.equal(cli(['run',media,'--dry-run']).completed, 0);
});

test('hard crash of the coordinator causes the real queue to stop before decoding', async t => {
    const { media, dir, cli, env, auto, queue } = fixture(t);
    writeFileSync(join(media, 'Film.mkv'), 'movie');
    writeFileSync(join(dir, 'doctor.mjs'), '');
    const mock = join(dir, 'mock.mjs');
    const signal = join(dir, 'tags-requested');
    const resume = join(dir, 'allow-response');
    writeFileSync(mock, `
        import { existsSync, writeFileSync } from 'node:fs';
        import { setTimeout as sleep } from 'node:timers/promises';
        globalThis.fetch = async () => {
            writeFileSync('tags-requested', 'yes');
            for (let n = 0; n < 200 && !existsSync('allow-response'); n++) await sleep(50);
            return Response.json({ models: [{ name: process.env.JFS_TRANSLATION_MODEL }] });
        };
    `);
    env.NODE_OPTIONS = '--import=' + pathToFileURL(mock).href;
    const child = spawn(process.execPath, ['auto.mjs', 'run', media], { cwd: dir, env, windowsHide: true });
    const exit = once(child, 'exit');
    const lock = join(queue, 'queue.lock');
    try {
        for (let n = 0; n < 200 && !existsSync(signal); n++) await sleep(50);
        assert.ok(existsSync(signal), 'worker never checked translation service');
        assert.ok(existsSync(lock));
        const owner = Number(readFileSync(lock, 'utf8'));
        const alive = () => {
            try { process.kill(owner, 0); return true; }
            catch (e) { if (e.code === 'ESRCH') return false; throw e; }
        };
        assert.ok(alive());
        child.kill('SIGKILL');
        await exit;
        writeFileSync(resume, 'yes');
        for (let n = 0; n < 200 && alive(); n++) await sleep(50);
        assert.equal(alive(), false, 'orphan still running');
        const batch = JSON.parse(readFileSync(join(auto, 'batch-status.json'), 'utf8'));
        assert.equal(batch.items[0].phase, 'Wartet');
        assert.equal(cli(['status']).phase, 'Unterbrochen');
        // Windows can terminate the entire process tree before the worker's
        // finally block. The next queue must safely reclaim that stale lock.
        const recovery = join(auto, 'recovery.json');
        writeFileSync(recovery + '.stop', '');
        const run = spawnSync(process.execPath, ['subtitle-queue.mjs', 'analyze', join(auto, 'batch.json'), recovery],
            { cwd: dir, env, windowsHide: true, encoding: 'utf8', timeout: 10000 });
        assert.equal(run.status, 0, run.stderr);
        assert.equal(JSON.parse(readFileSync(recovery, 'utf8')).stopped, true);
        assert.equal(existsSync(lock), false);
        writeFileSync(join(media, 'Film.de.forced.srt'), 'existing');
        assert.equal(cli(['run', media]).skipped, 1);
    } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill();
        writeFileSync(resume, 'yes');
    }
});

test('a stale PID cannot hide interrupted work or block a new scan', t => {
    const { media, auto, cli } = fixture(t);
    const path = join(media, 'Film.mkv');
    writeFileSync(path, 'film');
    writeFileSync(join(media, 'Film.de.forced.srt'), 'existing');
    writeFileSync(join(auto, 'auto.lock'), String(process.pid));
    const current = { path, phase: 'Whisper analysiert', percent: 62 };
    const stale = { root: media, runId: 'old', ownerPid: process.pid, running: true, stopped: false,
        items: [current], current, phase: 'Analyse' };
    writeFileSync(join(auto, 'status.json'), JSON.stringify(stale));
    const interrupted = cli(['status']);
    assert.equal(interrupted.phase, 'Unterbrochen');
    assert.equal(interrupted.current, null);
    assert.equal(interrupted.items[0].phase, 'Unterbrochen');
    assert.equal(interrupted.items[0].percent, 62);
    assert.equal(interrupted.pending, 1);
    assert.equal(interrupted.stopped, true);
    assert.equal(interrupted.running, false);
    assert.equal(cli(['run', media]).skipped, 1);
    assert.notEqual(cli(['status']).runId, stale.runId);
});

test('new sidecars and competing cuts are checked after preflight', t => {
    const { media, auto, dir, cli, env } = fixture(t);
    for (const name of ['Film', 'Schnee', 'Eis']) writeFileSync(join(media, name + '.mkv'), 'movie');
    env.TEST_MOVIES = media;
    writeFileSync(join(dir, 'doctor.mjs'), [
        "import { writeFileSync } from 'node:fs';",
        "import { join } from 'node:path';",
        "writeFileSync(join(process.env.TEST_MOVIES, 'Film.de.forced.srt'), 'existing');",
        "writeFileSync(join(process.env.TEST_MOVIES, 'Schnee.de.forced.srt'), '   ');",
        "writeFileSync(join(process.env.TEST_MOVIES, 'Eis.mp4'), 'another cut');",
    ].join('\n'));
    cli(['run', media], false);
    const state = cli(['status']);
    assert.equal(state.failed, 2);
    assert.equal(state.skipped, 1);
    assert.equal(state.pending, 0);
    assert.equal(existsSync(join(auto, 'batch.json')), false);
});

test('both review phases survive polling and a failed film is retried last', async t => {
    const {media,dir,queue,auto,env}=fixture(t);
    const files=['A','B','C'].map(name=>join(media,name+'.mkv'));
    for (const f of files) writeFileSync(f,'demo');
    writeFileSync(join(queue,'library-ledger.json'),JSON.stringify({[files[0].toLowerCase()]:{phase:'Prüfung nötig'}}));
    writeFileSync(join(dir,'doctor.mjs'),'');
    writeFileSync(join(dir,'subtitle-queue.mjs'),`
        import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
        import {setTimeout as wait} from 'node:timers/promises';
        export const isComplete=()=>false;
        if(process.argv[2]==='analyze'){
            const items=JSON.parse(readFileSync(process.argv[3]));
            const out=process.argv[4];
            items.forEach(item=>Object.assign(item,{phase:'Wartet',percent:0}));
            function save(running){writeFileSync(out+'.tmp',JSON.stringify({running,stopped:false,items}));renameSync(out+'.tmp',out)}
            for(const phase of ['Spracherkennung gegenprüfen','Bedeutung prüfen']){
                Object.assign(items[0],{phase,percent:phase.startsWith('B')?99:80});
                save(true);
                for(let n=0;n<150&&!existsSync(phase);n++)await wait(50);
            }
            items.forEach(item=>Object.assign(item,{phase:'Keine Vorschläge',percent:100}));
            save(false);
        }`);
    const child=spawn(process.execPath,['auto.mjs','run',media],{cwd:dir,env,windowsHide:true,stdio:'ignore'});
    const closed=once(child,'close');
    t.after(()=>{if(child.exitCode===null)child.kill()});
    for(const phase of ['Spracherkennung gegenprüfen','Bedeutung prüfen']){
        let current;
        for(let n=0;n<140&&child.exitCode===null;n++){
            await sleep(50);
            const status=join(auto,'status.json');
            if(existsSync(status))current=JSON.parse(readFileSync(status)).current;
            if(current?.phase===phase)break;
        }
        assert.equal(current?.phase,phase);
        assert.equal(current.path,files[1]);
        writeFileSync(join(dir,phase),'ok');
    }
    assert.equal((await closed)[0],0);
    assert.equal(JSON.parse(readFileSync(join(auto,'status.json'))).completed,3);
    assert.equal(JSON.parse(readFileSync(join(auto,'batch.json'))).at(-1).path,files[0]);
});

test('a locked library snapshot does not request stop or lose final results', { skip: process.platform !== 'win32' }, t => {
    const { media, dir, cli, auto } = fixture(t);
    writeFileSync(join(media, 'Film.mkv'), 'movie');
    writeFileSync(join(dir, 'doctor.mjs'), '');
    writeFileSync(join(dir, 'subtitle-queue.mjs'), `
        import { openSync, closeSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
        import { setTimeout as wait } from 'node:timers/promises';
        export const isComplete = () => false;
        if (process.argv[2] === 'analyze') {
            const items = JSON.parse(readFileSync(process.argv[3]));
            const out = process.argv[4];
            const fd = openSync('runs/auto/status.json', 'r');
            items[0].phase = 'Whisper analysiert';
            writeFileSync(out, JSON.stringify({running:true, stopped:false, items}));
            await wait(2400);
            closeSync(fd);
            if (existsSync(out+'.stop') || existsSync('runs/auto/status.json.stop')) throw Error('unwanted stop');
            items[0].phase = 'Keine Vorschläge';
            items[0].percent = 100;
            writeFileSync(out, JSON.stringify({running:false, stopped:false, items}));
        }`);
    const result = cli(['run', media]);
    assert.equal(result.completed, 1);
    assert.equal(result.failed, 0);
    assert.equal(JSON.parse(readFileSync(join(auto,'status.json'))).running, false);
});

test('a forged batch cannot redirect progress to a different film', t => {
    const { media, dir, cli } = fixture(t);
    writeFileSync(join(media, 'Film.mkv'), 'movie');
    writeFileSync(join(dir, 'doctor.mjs'), '');
    writeFileSync(join(dir, 'subtitle-queue.mjs'), [
        "import { writeFileSync } from 'node:fs';",
        "export const isComplete = () => false;",
        "if (process.argv[2] === 'analyze') writeFileSync(process.argv[4], JSON.stringify({",
        "running: false, stopped: false, items: [{path: 'other', phase: 'Keine Vorschläge', percent: 100}]}));",
    ].join('\n'));
    assert.match(cli(['run', media], false), /Status passt nicht/);
    const state = cli(['status']);
    assert.equal(state.completed, 0);
    assert.equal(state.items[0].path, join(media, 'Film.mkv'));
    assert.equal(state.pending, 1);
});

test('redirected status directories are rejected before creating any files', t => {
    const { media, dir, auto, cli } = fixture(t);
    const outside = join(dir, 'unrelated');
    mkdirSync(outside);
    rmSync(auto, { recursive: true });
    symlinkSync(outside, auto, 'junction');
    assert.match(cli(['run', media], false), /Verknüpfungen/);
    assert.equal(existsSync(join(outside, 'status.json')), false);
});

// Use the real coordinator, OS process boundaries and status I/O. Only the
// expensive GPU/translation worker is simulated for this volume test.
function syntheticWorker(dir) {
    writeFileSync(join(dir, 'doctor.mjs'), '');
    writeFileSync(join(dir, 'subtitle-queue.mjs'), `
        import { appendFileSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
        import { parse } from 'node:path';
        export const isComplete = () => false;
        if (process.argv[2] === 'analyze') {
            if (Number(process.env.JFS_AUTO_PARENT_PID) !== process.ppid) throw new Error('Parent mismatch');
            const items = JSON.parse(readFileSync(process.argv[3]));
            if (!items.length || items.length > 8) throw new Error('Invalid batch size');
            for (const item of items) {
                const n = Number(parse(item.path).name.slice(4));
                const failed = process.env.TEST_FAILURES && n >= 4 && n <= 11;
                item.phase = failed ? 'Prüfung nötig' : 'Keine Vorschläge';
                item.percent = failed ? 0 : 100;
                if (failed) item.error = 'test';
            }
            appendFileSync('processed.txt', JSON.stringify(items.map(i => i.path)) + '\\n');
            const out = process.argv[4];
            writeFileSync(out + '.tmp', JSON.stringify({ items, running: false, stopped: false }));
            renameSync(out + '.tmp', out);
        }`);
}

test('explicit retry prioritizes failed films only in the same stopped library', t => {
    const {media,dir,auto,cli}=fixture(t);
    syntheticWorker(dir);
    const files=['A','B','C'].map(name=>join(media,name+'.mkv'));
    for (const f of files) writeFileSync(f,'demo');
    const previous={root:dir,running:false,items:[{path:files[2],phase:'Prüfung nötig'}]};
    const save=()=>writeFileSync(join(auto,'status.json'),JSON.stringify(previous));
    save();
    assert.match(cli(['run',media,'--retry-failed-first'],false),/desselben Ordners/);
    previous.root=media;
    save();
    cli(['run',media,'--retry-failed-first']);
    assert.deepEqual(JSON.parse(readFileSync(join(dir,'processed.txt'),'utf8')),[files[2],files[0],files[1]]);
});

test('a series of failures spanning two batches prevents further dispatch', t => {
    const { media, dir, cli, env } = fixture(t);
    syntheticWorker(dir);
    env.TEST_FAILURES = 'yes';
    for (let n = 0; n < 24; n++) writeFileSync(join(media, 'Film' + n + '.mkv'), 'movie');
    assert.match(cli(['run', media], false), /Acht Filme/);
    const result = cli(['status']);
    assert.equal(result.failed, 8);
    assert.equal(result.completed, 8);
    assert.equal(result.pending, 8);
    assert.equal(result.phase, 'Fehler');
});

test('1001 synthetic movies pass through 126 batches exactly once', t => {
    const { media, dir, cli } = fixture(t);
    syntheticWorker(dir);
    for (let n = 0; n < 1001; n++) writeFileSync(join(media, 'Film' + n + '.mkv'), 'movie');
    const result = cli(['run', media]);
    const batches = readFileSync(join(dir, 'processed.txt'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
    assert.equal(batches.length, 126);
    assert.equal(new Set(batches.flat()).size, 1001);
    assert.deepEqual(batches.flat(), cli(['status']).items.map(item => item.path));
    assert.equal(result.phase, 'Abgeschlossen');
    assert.equal(result.completed, 1001);
    assert.equal(result.pending, 0);
    assert.equal(result.failed, 0);
    assert.equal(result.reviewCount, 0);
});
