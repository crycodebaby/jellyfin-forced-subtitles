// Read-only startup checks. Never scan movie folders or start a model server here.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(import.meta.url);
const expected = '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2';
const url = 'http://127.0.0.1:11434/api/tags';

export async function checkTranslation(name, request = fetch) {
    if (!name || /cloud/i.test(name)) throw new Error('Lokales Ollama-Modell auswählen.');
    let data;
    try {
        const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error();
        data = await response.json();
    } catch {
        throw new Error('Ollama antwortet nicht lokal. Ollama starten und erneut versuchen.');
    }
    const model = Array.isArray(data?.models) && data.models.find(m => m?.name === name);
    if (!model) throw new Error('Ollama-Modell fehlt. Mit ollama list prüfen: ' + name);
    if (model.remote_model || model.remote_host || model.details?.remote_host) {
        throw new Error('Remote-Modell abgelehnt. Bitte ein lokales Modell verwenden.');
    }
}

export async function verifyModel(path, digest = expected) {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    if (hash.digest('hex') !== digest) throw new Error('Whisper-Modell beschädigt oder falsche Version. Setup prüfen.');
}

function probe(file, args) {
    const result = spawnSync(file, args, { windowsHide: true, timeout: 10000, encoding: 'utf8' });
    if (result.error || result.status !== 0) throw new Error('Programm nicht startklar: ' + file);
}

export async function doctor(env = process.env) {
    if (process.platform !== 'win32' || process.arch !== 'x64' || Number(process.versions.node.split('.')[0]) < 24)
        throw new Error('Windows x64 und Node.js 24 oder neuer erforderlich.');
    if (!/^(?:[1-9]|1[0-6])$/.test(env.JFS_BATCH_SIZE ?? '8'))
        throw new Error('JFS_BATCH_SIZE muss zwischen 1 und 16 liegen.');
    const root = dirname(here);
    const bin = env.JFS_FFMPEG_DIR || join(env.ProgramFiles, 'Jellyfin', 'Server');
    const engine = join(root, 'tools', 'whisper-vulkan');
    const weights = join(root, 'models', 'ggml-large-v3-turbo-q5_0.bin');
    for (const file of [weights, ...['ggml-vulkan.dll','whisper.dll','whisper-cli.exe'].map(f => join(engine,f))]) {
        const stat = statSync(file, { throwIfNoEntry: false });
        if (!stat?.isFile() || !stat.size) throw new Error('Setup.ps1 prüfen. Datei fehlt oder ist leer: ' + file);
    }
    for (const tool of ['ffmpeg.exe','ffprobe.exe']) probe(join(bin,tool), ['-version']);
    probe(env.JFS_PWSH || 'pwsh.exe', ['-NoProfile','-NonInteractive','-Command','if ($PSVersionTable.PSVersion.Major -lt 7) { exit 1 }']);
    probe(join(engine, 'whisper-cli.exe'), ['--help']);
    await checkTranslation(env.JFS_TRANSLATION_MODEL || 'qwen3.5:9b-q8_0');
    await verifyModel(weights);
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
    try {
        await doctor();
        console.log('Startprüfung bestanden. Vulkan wird bei der ersten Transkription geprüft.');
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
