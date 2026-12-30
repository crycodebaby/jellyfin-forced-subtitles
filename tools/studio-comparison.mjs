// Compare the same completed Vulkan decode before and after generation of
// the Studio draft. References belong only to evaluation, never to the guard.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { check, digest, receipt, sha256 } from './scene-evidence.mjs';
import { evaluateV3 } from './scene-v3.mjs';
import { readActivity } from './studio-activity.mjs';
import { studioDraft } from './studio-audio.mjs';

export const generationHash = digest(['studio-audio.mjs', 'studio-activity.mjs', 'studio-language.mjs']
    .map(name => sha256(readFileSync(new URL(name, import.meta.url)))));

export async function compareStudio(dir, cases, data, before, baseline) {
    const save = (name, value) => writeFileSync(join(dir, name + '.json'), JSON.stringify(value), { flag: 'wx' });
    const load = name => readFileSync(join(dir, name + '.json'));
    check(before.complete && before.scenes.length === cases.length && sha256(load('run')) === baseline.runHash &&
        sha256(load('inventory')) === baseline.inventoryHash && sha256(load('reference')) === baseline.referenceHash);
    const { scenes, ...common } = data;
    const config = { parent: baseline, previous: data.configurationHash, generationHash };
    common.configurationHash = digest(config);
    const inventory = { ...common, scenes: [] }, next = { ...common, scenes: [] };
    save('studio-configuration', config);
    const acoustic = [];
    for (const [i, scene] of scenes.entries()) {
        const path = cases[i].path;
        check(sha256(readFileSync(path)) === scene.sourceHash);
        const frames = await readActivity({ path, durationMs: scene.durationMs, audioStreamIndex: scene.stream });
        acoustic.push({ id: scene.id, frames });
        const { rows, srt } = studioDraft(scene.rows, frames, scene.durationMs);
        check(rows.length === scene.rows.length && rows.every((r, k) => {
            const old = scene.rows[k];
            return ['id', 'end', 'original', 'de', 'audit'].every(f => r[f] === old[f]) &&
                (r.start === old.start || (r.detectedStart === old.start && r.voice.onsetMs === r.start)) &&
                (r.status === old.status || (old.status === 'foreign' && ['unclear','overlap'].includes(r.status)));
        }));
        inventory.scenes.push(receipt(scene, rows, srt));
        const shifted = new Set(rows.filter(r => r.detectedStart != null).map(r => r.id));
        const annotations = scene.annotations.map(({activity,...rest}) =>
            shifted.has(rest.id) ? rest : { ...rest, activity });
        next.scenes.push({ ...scene, rows, srt, annotations });
    }
    save('studio-frames', acoustic);
    save('studio-inventory', inventory);
    save('studio-run', next);
    const pins = { referenceHash: baseline.referenceHash, runHash: digest(next), inventoryHash: digest(inventory) };
    const after = evaluateV3(load('reference'), load('studio-run'), load('studio-inventory'), pins);
    save('studio-report', after);
    const comparisons = before.scenes.map((old, i) => {
        const now = after.scenes[i];
        const facts = s => ({
            direct: s.cues.filter(c => c.display).length, pending: s.cues.filter(c => !c.display && c.issues.includes('review')).length,
            warned: s.cues.filter(c => c.display && c.reason).length,
            falseAlarms: s.cues.filter(c => c.issues.includes('falseAlarm')).length,
            intrusions: s.cues.filter(c => c.issues.includes('negativeIntrusion')).length,
            speech: s.utterances.map(u => ({ outcome:u.outcome, start:u.timing?.speechStartDeltaMs ?? null,
                end:u.timing?.speechEndDeltaMs ?? null, missed:u.missedMs, gap:u.draftGapMs, meaningOpen:u.meaningOpen }))
        });
        return { id:old.id, group:i < 8 ? 'baseline' : i < 12 ? 'variants' : i < 16 ? 'levels' : 'transfer',
            before:facts(old), after:facts(now) };
    });
    save('studio-comparison', { baseline, pins, generationHash, framesHash: digest(acoustic), comparisons });
    console.log('Studio SHA-256', pins, generationHash);
    for (const item of comparisons) console.log(JSON.stringify(item));
    console.log('Studio', after.totals);
    // A held proposal is still an unresolved case. No quality-pass shortcut.
    return after;
}
