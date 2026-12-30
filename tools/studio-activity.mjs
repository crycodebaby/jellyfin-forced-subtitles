import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { sha256, check } from './scene-evidence.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const model = join(root, 'music', 'yamnet.onnx');
const hop = 480;
const core = 60 * hop;
const context = 2 * hop;

// Stream bounded chunks of the selected track. Retain the temporal score
// cells only. No PCM on disk and no model server or worker invocation.
export async function readActivity(source, checkpoint = () => {}) {
    check(sha256(readFileSync(model)) === '1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19');
    const ffmpeg = join(process.env.JFS_FFMPEG_DIR ?? join(process.env.ProgramFiles, 'Jellyfin', 'Server'), 'ffmpeg.exe');
    const ort = createRequire(join(root, 'music', 'package.json'))('onnxruntime-node');
    const session = await ort.InferenceSession.create(model, { intraOpNumThreads: 2 });
    const frames = [];
    const { audioStreamIndex, durationMs, path } = source;
    try {
        for (let start = 0; start < durationMs; start += core) {
            checkpoint();
            const offset = Math.max(start - context, 0), limit = Math.min(durationMs, start + core);
            const end = Math.min(durationMs, limit + context);
            const pcm = spawnSync(ffmpeg, ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file',
                '-ss', String(offset / 1000), '-i', path, '-map', '0:' + audioStreamIndex,
                '-t', String((end - offset) / 1000), '-vn', '-sn', '-dn', '-f', 'f32le',
                '-ar', '16000', '-ac', '1', 'pipe:1'], { windowsHide: true, timeout: 90000, maxBuffer: 4000000 });
            check(pcm.status === 0 && pcm.stdout.byteLength % 4 === 0);
            if (!pcm.stdout.length) continue;
            const audio = new Float32Array(pcm.stdout.buffer, pcm.stdout.byteOffset, pcm.stdout.byteLength / 4);
            const output = await session.run({ waveform: new ort.Tensor('float32', audio, [audio.length]) });
            const scores = Object.values(output).find(t => t.dims[1] === 521);
            check(scores);
            // A 960 ms window starts every 480 ms. Assign disjoint cells
            // halfway between centres including a clipped cell at each edge.
            for (let i = 0; i < scores.dims[0]; i++) {
                const mid = offset + (i + 1) * hop;
                const from = Math.max(start, i ? mid - hop / 2 : offset);
                const to = Math.min(limit, offset + Math.floor(audio.length / 16),
                    i + 1 === scores.dims[0] ? mid + hop : mid + hop / 2);
                if (to <= from) continue;
                const levels = [];
                for (let ms = from; ms + 20 <= to; ms += 20) {
                    let sum = 0;
                    const base = (ms - offset) * 16;
                    for (let j = 0; j < 320; j++) sum += audio[base + j] ** 2;
                    levels.push(Math.sqrt(sum / 320));
                }
                frames.push({ start: from, end: to, levels,
                    speech: scores.data[i * 521], music: scores.data[i * 521 + 132] });
            }
        }
        checkpoint();
        return frames;
    } finally { await session.release(); }
}
