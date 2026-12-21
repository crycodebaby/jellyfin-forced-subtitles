import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const file = fileURLToPath(new URL('./yamnet.onnx', import.meta.url));
const digest = '1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19';
const ort = createRequire(import.meta.url)('onnxruntime-node');
const existing = existsSync(file);
let bytes;
if (existing) bytes = readFileSync(file);
else {
    if (process.argv.includes('--verify')) throw new Error('YAMNet fehlt.');
    const response = await fetch('https://huggingface.co/zeropointnine/yamnet-onnx/resolve/ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf/yamnet.onnx',
        { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error('YAMNet HTTP ' + response.status);
    bytes = new Uint8Array(await response.arrayBuffer());
}
if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('YAMNet-Prüfsumme falsch.');
const session = await ort.InferenceSession.create(bytes, { intraOpNumThreads: 2 });
try {
    const input = new ort.Tensor('float32', new Float32Array(16000), [16000]);
    const result = await session.run({ waveform: input });
    if (!Object.values(result).some(t => t.dims[1] === 521)) throw new Error('AudioSet-Ausgabe fehlt.');
} finally { await session.release(); }
if (!existing) writeFileSync(file, bytes, { flag: 'wx' });
console.log('YAMNet bereit. Prüfsumme und lokaler Testlauf bestanden.');
