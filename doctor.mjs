// Standalone checks are read-only. Only a queue worker may start Ollama.
import { pathToFileURL } from 'node:url';

export async function checkTranslation(name, request = fetch, port = '') {
    const { listLocalModels, requireLocalModel, validateModelName } = await import('./subtitle-queue.mjs');
    validateModelName(name);
    const models = await listLocalModels(port, request);
    requireLocalModel(models, name, port);
}

export async function verifyModel(path, digest) {
    const queue = await import('./subtitle-queue.mjs');
    return queue.verifyModel(path, digest);
}

export async function doctor(env = process.env, { toolsOnly = false } = {}) {
    // Import inside the CLI error boundary so configuration errors remain readable.
    const { checkInstallation } = await import('./subtitle-queue.mjs');
    const weights = checkInstallation(env);
    await verifyModel(weights);
    if (!toolsOnly) {
        await checkTranslation(env.JFS_TRANSLATION_MODEL || 'qwen3.5:9b-q8_0', fetch, env.JFS_LLAMA_PORT);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const toolsOnly = process.argv[2] === '--tools-only';
        if (process.argv.length > (toolsOnly ? 3 : 2)) throw new Error('Aufruf: node doctor.mjs [--tools-only]');
        await doctor(process.env, { toolsOnly });
        console.log(toolsOnly ? 'Lokale Werkzeuge und Whisper-Modell geprüft.' :
            'Startprüfung bestanden. Vulkan wird bei der ersten Transkription geprüft.');
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
