// Local WPF command channel. One UTF-8 request and one response per process.
// No endpoint, credential, service-start or media-queue commands.
import { mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStudio, StudioError } from './studio-state.mjs';
import { regular } from './studio-source.mjs';
import { check } from './scene-evidence.mjs';

let studio;
try {
    const test = process.argv[2] === '--test-local';
    check(process.argv.length === (test ? 3 : 2));
    const root = dirname(dirname(fileURLToPath(import.meta.url)));
    let parent = join(root, 'runs');
    if (test) {
        parent = regular(process.env.STUDIO_TEST_DIR, true);
        check(parent.startsWith(realpathSync.native(tmpdir()) + sep));
    } else {
        mkdirSync(parent, { recursive:true });
        regular(parent, true);
    }
    let input = '';
    process.stdin.setEncoding('utf8');
    for await (const part of process.stdin) {
        input += part;
        check(input.length <= 32768);
    }
    const cmd = JSON.parse(input.replace(/^\uFEFF/, ''));
    studio = openStudio(join(parent, 'studio'));
    const result = await studio.execute(cmd);
    console.log(JSON.stringify(result));
} catch (error) {
    console.log(JSON.stringify({ ok:false, validation:error.validation === true, error:error instanceof StudioError ? error.message :
        'Auftrag nicht übernommen. Lokale Dateien, Prüfstand und Speicher prüfen.' }));
    process.exitCode = 1;
} finally { studio?.close(); }
