import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTranslation, verifyModel, doctor } from '../doctor.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const reply = model => async (url, opts) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/tags');
    assert.equal(opts.redirect,'error');
    assert.ok(opts.signal instanceof AbortSignal);
    return Response.json({models:[model]});
};

test('accepts only installed local models', async () => {
    await checkTranslation('local', reply({name:'local'}));
    await assert.rejects(checkTranslation('other',reply({name:'local'})), /fehlt/);
    await assert.rejects(checkTranslation('local',reply({name:'local',remote_host:'remote'})), /Remote/);
    await assert.rejects(checkTranslation('model:cloud',reply({name:'model:cloud'})), /Lokales/);
});
test('translation service failure stops processing', async () => {
    await assert.rejects(checkTranslation('local', async () => new Response('',{status:503})), /Ollama/);
    await assert.rejects(checkTranslation('local', async () => Response.json({})), /fehlt/);
});
test('rejects invalid group size before any program starts', async () => {
    for (const value of ['0','17','1.5','8x']) await assert.rejects(doctor({JFS_BATCH_SIZE:value}), /JFS_BATCH_SIZE/);
});
test('streamed file verification rejects corrupted data', async () => {
    const path = fileURLToPath(import.meta.url);
    await verifyModel(path,createHash('sha256').update(readFileSync(path)).digest('hex'));
    await assert.rejects(verifyModel(path), /beschädigt/);
});
