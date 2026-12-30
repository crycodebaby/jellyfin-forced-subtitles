import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTranslation, verifyModel, doctor } from '../doctor.mjs';

const reply = model => async (url, opts) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/tags');
    assert.equal(opts.redirect, 'error');
    assert.ok(opts.signal instanceof AbortSignal);
    return Response.json({ models: [model] });
};

test('accepts only installed local models and never requests a cloud model', async () => {
    await checkTranslation('local', reply({ name: 'local' }));
    await assert.rejects(checkTranslation('other', reply({ name: 'local' })), /fehlt/);
    for (const flags of [{ remote_host: 'remote' }, { remote_model: 'remote' },
        { details: { remote_host: 'remote' } }, { details: { remote_model: 'remote' } }]) {
        await assert.rejects(checkTranslation('local', reply({ name: 'local', ...flags })), /Remote/);
    }
    for (const name of ['', ' ', 'model:cloud']) {
        await assert.rejects(checkTranslation(name, () => assert.fail('unexpected request')), /Lokales/);
    }
});

test('translation service failure stops processing', async () => {
    await assert.rejects(checkTranslation('local', async () => new Response('', { status: 503 })), /Ollama/);
    await assert.rejects(checkTranslation('local', async () => Response.json({})), /fehlt/);
    await assert.rejects(checkTranslation('local', async () => new Response('invalid')), /Ollama/);
});

test('llama.cpp preflight uses only the configured loopback port and exact model ID', async () => {
    const respond = async (url, opts) => {
        assert.equal(url, 'http://127.0.0.1:18764/v1/models');
        assert.equal(opts.redirect, 'error');
        assert.ok(opts.signal instanceof AbortSignal);
        return Response.json({ data: [{ id: 'my-model' }] });
    };
    await checkTranslation('my-model', respond, '18764');
    await assert.rejects(checkTranslation('other', respond, '18764'), /fehlt/);
    await assert.rejects(checkTranslation('my-model', async () =>
        Response.json({ data: [{ id: 'my-model', remote_host: 'outside' }] }), '18764'), /Remote/);
    for (const port of ['65536', '0', '80@outside.invalid']) {
        await assert.rejects(checkTranslation('local', () => assert.fail('unexpected request'), port), /Portnummer/);
    }
});

test('rejects invalid group size before any program starts', async () => {
    for (const value of ['0', '17', '1.5', '8x']) await assert.rejects(doctor({ JFS_BATCH_SIZE: value }), /JFS_BATCH_SIZE/);
});

test('streamed file verification rejects corrupted data', async () => {
    const path = fileURLToPath(import.meta.url);
    await verifyModel(path, createHash('sha256').update(readFileSync(path)).digest('hex'));
    await assert.rejects(verifyModel(path), /beschädigt/);
});

function fixture(t) {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-preflight-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    for (const name of ['doctor.mjs', 'subtitle-queue.mjs']) {
        copyFileSync(new URL('../' + name, import.meta.url), join(dir, name));
    }
    mkdirSync(join(dir, 'models'));
    writeFileSync(join(dir, 'models', 'ggml-large-v3-turbo-q5_0.bin'), 'corrupt');
    writeFileSync(join(dir, 'input.json'), JSON.stringify([{ path: 'example.mkv' }]));
    writeFileSync(join(dir, 'fake.mjs'), `
        import cp from 'node:child_process';
        import { syncBuiltinESMExports } from 'node:module';
        import { appendFileSync } from 'node:fs';
        cp.spawn = (cmd, args) => {
            appendFileSync('spawned', cmd + ' ' + args[0]);
            throw new Error('test launch intercepted');
        };
        syncBuiltinESMExports();
        globalThis.fetch = async () => {
            appendFileSync('requested', 'x');
            if (process.env.MODE === 'timeout') throw new DOMException('timeout', 'TimeoutError');
            if (process.env.MODE === 'refused') throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
            if (process.env.MODE === 'remote') return Response.json({ models: [{ name: 'local', remote_model: 'x' }] });
            if (process.env.MODE === 'json') return new Response('not json');
            return new Response(null, { status: 503 });
        };
    `);
    const run = (args, settings = {}) => {
        const child = spawnSync(process.execPath, ['--import', './fake.mjs', ...args], {
            cwd: dir, timeout: 15000, windowsHide: true, encoding: 'utf8',
            env: { ...process.env, JFS_AUTO_PARENT_PID: '', JFS_BATCH_SIZE: '16', JFS_TRANSLATION_MODEL: 'local',
                JFS_LLAMA_PORT: '', ...settings },
        });
        assert.ifError(child.error);
        assert.equal(child.status, 1, child.stderr);
        assert.equal(existsSync(join(dir, 'runs/queue/queue.lock')), false);
        return child.stderr;
    };
    return { dir, run };
}

test('bad CLI arguments and invalid settings fail without starting a queue or server', t => {
    const { dir, run } = fixture(t);
    assert.match(run(['doctor.mjs', '--unknown']), /Aufruf/);
    assert.match(run(['doctor.mjs'], { JFS_BATCH_SIZE: '17' }), /JFS_BATCH_SIZE/);
    assert.match(run(['doctor.mjs'], { JFS_LLAMA_PORT: 'localhost' }), /Portnummer/);
    assert.equal(existsSync(join(dir, 'runs')), false);
    assert.equal(existsSync(join(dir, 'requested')), false);
    assert.equal(existsSync(join(dir, 'spawned')), false);
});

const analyze = ['subtitle-queue.mjs', 'analyze', 'input.json', 'state.json'];
test('direct analysis verifies weights before contacting a service or decoding', t => {
    const { dir, run } = fixture(t);
    assert.match(run(analyze), /beschädigt/);
    assert.equal(existsSync(join(dir, 'requested')), false);
    assert.equal(existsSync(join(dir, 'spawned')), false);
    assert.equal(JSON.parse(readFileSync(join(dir, 'state.json'))).running, false);
});

test('only a refused Ollama connection allows one local server start', t => {
    const { dir, run } = fixture(t);
    const worker = { JFS_AUTO_PARENT_PID: String(process.pid) };
    for (const MODE of ['timeout', 'json', 'http', 'remote']) {
        assert.match(run(analyze, { ...worker, MODE }), MODE === 'remote' ? /Remote/ : /Ollama/);
    }
    assert.match(run(analyze, { ...worker, MODE: 'refused', JFS_LLAMA_PORT: '18764' }), /llama\.cpp/);
    assert.equal(existsSync(join(dir, 'spawned')), false);
    assert.match(run(analyze, { ...worker, MODE: 'refused' }), /test launch intercepted/);
    assert.equal(readFileSync(join(dir, 'spawned'), 'utf8'), 'ollama.exe serve');
});
