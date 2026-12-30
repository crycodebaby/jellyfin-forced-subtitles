// Read-only repeat of the bounded synthetic comparison. Supply the archived
// digest of studio-comparison.json from outside the mutable result directory.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, sha256, digest } from './scene-evidence.mjs';
import { generationHash } from './studio-comparison.mjs';
import { studioDraft, guardProposal } from './studio-audio.mjs';
import { evaluateV3 } from './scene-v3.mjs';

export function replay(dir, pin) {
    const bytes = key => readFileSync(join(dir, key + '.json'));
    const parse = data => JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(data));
    const input = bytes('studio-comparison');
    check(sha256(input) === pin);
    const trial = parse(input);
    const reference = bytes('reference');
    const before = bytes('run'), after = bytes('studio-run'), frames = bytes('studio-frames');
    check(trial.framesHash === sha256(frames) && trial.generationHash === generationHash);
    const previous = evaluateV3(reference,before,bytes('inventory'),trial.baseline);
    const current = evaluateV3(reference,after,bytes('studio-inventory'),trial.pins);
    check(previous.referenceHash === current.referenceHash && previous.origin === 'synthetic' &&
        current.origin === 'synthetic' && previous.asr === 'vulkan' && current.asr === 'vulkan' &&
        previous.translation === 'simulated' && current.translation === 'simulated');
    check(sha256(bytes('configuration')) === previous.configurationHash &&
        sha256(bytes('studio-configuration')) === current.configurationHash);
    check(digest(previous) === sha256(bytes('report')) && digest(current) === sha256(bytes('studio-report')));
    const original = parse(before).scenes, actual = parse(after).scenes, measured = parse(frames);
    check(original.length === measured.length && original.length === actual.length);
    for (const [i, scene] of original.entries()) {
        check(scene.id === actual[i].id && scene.id === measured[i].id);
        const draft = studioDraft(scene.rows, measured[i].frames, scene.durationMs);
        check(digest(draft.rows) === digest(actual[i].rows) && draft.srt === actual[i].srt);
    }
    return { previous, current, measured };
}

// Explicitly artificial permissive text over real score cells, even where
// the worker had already held all lines before this stage could be reached.
export function challengeNoise(measured, recipes) {
    return recipes.map(({id,start,end}) => {
        const { frames } = measured.find(m => m.id === id);
        check(start >= 0 && start < end && end <= frames.at(-1).end);
        const result = guardProposal({id:1,start,end,original:'Oui',de:'Ja',language:'fr',
            speechConfirmed:true,wordConfidence:0.99,status:'foreign',audit:'ok'}, {frames});
        return {id,status:result.status,adjusted:result.start !== start,supportedMs:result.voice.supportedMs};
    });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    try {
        check(process.argv.length === 4);
        const {previous,current,measured} = replay(process.argv[2],process.argv[3].toLowerCase());
        console.log('Reproduktion bestätigt', current.scenes.length, 'Szenen', previous.exitCode, current.exitCode);
        // Only the pinned 20-case pilot has this layout.
        if (current.referenceHash === 'ed9b00e98e1ade2f2d268b3029cf6689c3741cfbe910b57a8687fdd7db0c7dd4') {
            console.log('Zusätzlich simulierte Zeilen im Störsignal', challengeNoise(measured, [
                {id:15,start:12970,end:13330}, {id:16,start:15390,end:26390}, {id:20,start:12170,end:18400}
            ]));
        }
        process.exitCode = current.exitCode;
    } catch {
        console.error('Vergleich unvollständig. Eingaben, Prüfsummen und Programmstand prüfen.');
        process.exitCode = 1;
    }
}
