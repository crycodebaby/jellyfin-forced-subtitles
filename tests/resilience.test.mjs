import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { progressWriter, recoverFilm } from '../subtitle-queue.mjs';

const error = code => Object.assign(new Error(code), { code });
const windows = { skip: process.platform !== 'win32' };
function temporary(t) {
    const dir = mkdtempSync(join(tmpdir(), 'jfs-lock-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    return join(dir, 'batch-status.json');
}

test('one latest snapshot survives a 1.3s Windows reader lock without failing the film', windows, async t => {
    const file = temporary(t);
    writeFileSync(file, '{"percent":0}');
    const state = { running: true };
    const writer = progressWriter(file, state);
    const fd = openSync(file, 'r');
    try {
        for (let percent = 1; percent <= 98; percent++) {
            state.percent = percent;
            writer.send(true);
            writer.check();
        }
        await sleep(1300);
        assert.equal(JSON.parse(readFileSync(file)).percent, 0);
    } finally { closeSync(fd); }
    for (let n = 0; n < 60 && JSON.parse(readFileSync(file)).percent !== 98; n++) await sleep(100);
    assert.equal(JSON.parse(readFileSync(file)).percent, 98);
    state.running = false;
    writer.finish();
    assert.deepEqual(JSON.parse(readFileSync(file)), state);
});

test('persistent lock refuses false success, retains old snapshot and removes only its own temp', windows, t => {
    const file = temporary(t);
    writeFileSync(file, '{}');
    const fd = openSync(file, 'r');
    try {
        const writer = progressWriter(file, { running: false });
        writer.send();
        assert.throws(() => writer.finish(), e => ['EPERM','EACCES','EBUSY'].includes(e.code));
        assert.equal(readFileSync(file, 'utf8'), '{}');
        assert.deepEqual(readdirSync(join(file, '..')), ['batch-status.json']);
    } finally { closeSync(fd); }
});

test('progress coalesces bursts, prioritizes phase changes and never writes after shutdown', async () => {
    const writes = [], state = { percent: 0 };
    const writer = progressWriter('mock', state, (_, json, durable) => writes.push([JSON.parse(json).percent, durable]));
    for (let i=0; i<10000; i++) { state.percent=i; writer.send(); }
    writer.send(true);
    state.percent=10000;
    writer.send();
    writer.finish();
    await sleep(1100);
    assert.deepEqual(writes, [[0,false],[9999,false],[10000,true]]);
});

test('storage exhaustion is visible and never classified as retryable sharing contention', async () => {
    const writer = progressWriter('mock', {}, () => { throw error('ENOSPC'); });
    writer.send();
    assert.throws(() => writer.check(), { code:'ENOSPC' });
    assert.throws(() => writer.finish(), { code:'ENOSPC' });
    for (const code of ['ENOSPC','ENOENT','EIO','EINVAL']) {
        await assert.rejects(recoverFilm(() => { throw error(code); }, () => {}, assert.fail), { code });
    }
});

test('technical recovery retries twice at most, preserves checkpoints and respects stop during backoff', async () => {
    const attempts=[];
    let cached=false;
    const result = await recoverFilm(() => {
        if (!cached) { cached=true; throw Object.assign(new Error('503'),{httpStatus:503}); }
        return 'cached';
    }, () => {}, n => attempts.push(n));
    assert.equal(result,'cached');
    assert.deepEqual(attempts,[1]);
    let count=0;
    await assert.rejects(recoverFilm(() => { count++; throw error('EBUSY'); }, () => {}, () => {}), {code:'EBUSY'});
    assert.equal(count,3);
    let stop=false;
    await assert.rejects(recoverFilm(() => { throw error('ECONNRESET'); },
        () => { if(stop) throw error('STOP'); }, () => { stop=true; }), {code:'STOP'});
});
