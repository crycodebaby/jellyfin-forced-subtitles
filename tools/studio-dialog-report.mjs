// Read-only comparison on a separately pinned, synthetic Studio replay.
// Never pass annotations to the generator or print any text from a scene.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, digest, indexById, interval, positive, receipt, sha256 } from './scene-evidence.mjs';
import { evaluateV3 } from './scene-v3.mjs';
import { replay } from './studio-replay.mjs';
import { dialogDraft, dialogVersion } from './studio-dialog.mjs';
import { turnsDraft, turnsVersion } from './studio-turns.mjs';

const duration = r => r.end-r.start;
const sumMs = rows => rows.reduce((ms,r)=>ms+duration(r),0);
const transitionCounts = () => ({total:0,directBoth:0,newHold:0,notDirectEither:0});
const statuses = new Set(['foreign','unclear','overlap','german','music']);

// Complement of the union, with half-open intervals. Never insert new
// subtitles for activity, nor equate uncovered time with missed dialogue.
export function listeningGaps(rows, frames, durationMs) {
    check(positive(durationMs) && Array.isArray(frames));
    indexById(rows);
    const gaps = [];
    let cursor = 0;
    for (const row of [...rows].sort((a,b)=>a.start-b.start)) {
        interval(row,durationMs);
        if (row.start > cursor) gaps.push({start:cursor,end:row.start});
        cursor = Math.max(cursor,row.end);
    }
    if (cursor < durationMs) gaps.push({start:cursor,end:durationMs});
    cursor = 0;
    for (const frame of frames) {
        interval(frame,durationMs);
        check(frame.start >= cursor && Number.isFinite(frame.speech) && frame.speech >= 0 && frame.speech <= 1);
        cursor = frame.end;
    }
    let at = 0;
    return gaps.map(gap => {
        while (frames[at]?.end <= gap.start) at++;
        const hints = [];
        let measuredMs = 0;
        for (let i=at; frames[i]?.start < gap.end; i++) {
            const f = frames[i], ms = Math.min(f.end,gap.end)-Math.max(f.start,gap.start);
            measuredMs += ms;
            if (f.speech >= 0.42) { // same hint as guardProposal
                const start = Math.max(f.start,gap.start), end = Math.min(f.end,gap.end);
                if (hints.at(-1)?.end === start) hints.at(-1).end = end;
                else hints.push({start,end});
            }
        }
        return {...gap,hints,speechHintMs:sumMs(hints),unmeasuredMs:duration(gap)-measuredMs};
    });
}

// One transition per row. 'French' is only the ASR hint here. Worker
// statuses may already contain downstream holds; no model status inferred.
export function dialogInventory(worker, studio, frames, durationMs) {
    const gaps = listeningGaps(worker,frames,durationMs);
    const after = indexById(studio);
    check(after.size === worker.length);
    const all = transitionCounts(), translated = transitionCounts(), french = transitionCounts();
    let shifted = 0, warned = 0;
    for (const [i,row] of worker.entries()) {
        const next = after.get(row.id);
        check(next && next === studio[i] && (!i || next.start >= studio[i-1].start) &&
            ['original','language','de','end','sourceLanguage','targetLanguage','otherLanguage','autoLanguage',
                'languageRetry','audit','meaning','wordConfidence','speechConfirmed'].every(k=>next[k] === row[k]));
        interval(next,durationMs);
        check(statuses.has(row.status) && (next.status === row.status ||
            row.status === 'foreign' && ['unclear','overlap'].includes(next.status)));
        check(next.start === row.start || (row.status === 'foreign' && next.start > row.start &&
            next.detectedStart === row.start && next.voice?.onsetMs === next.start));
        const key = next.status === 'foreign' ? 'directBoth' : row.status === 'foreign' ? 'newHold' : 'notDirectEither';
        const add = tally => { tally.total++; tally[key]++; };
        add(all);
        if (row.de.trim()) {
            add(translated);
            if (/^(fr|fra|fre)(-|$)/i.test(row.language)) add(french);
        }
        if (row.start !== next.start) shifted++;
        if (next.reason) warned++;
    }
    const workerGapMs = sumMs(gaps);
    const shiftedGapMs = sumMs(listeningGaps(studio,[],durationMs)) - workerGapMs;
    return {all,translated,french,shifted,withReason:warned,gaps:gaps.length,workerGapMs,shiftedGapMs,
        speechHintMs:gaps.reduce((n,g)=>n+g.speechHintMs,0),
        unmeasuredMs:gaps.reduce((n,g)=>n+g.unmeasuredMs,0)};
}

export function compareDialog(dir,pin,version=dialogVersion) {
    check([dialogVersion,turnsVersion].includes(version));
    const generate = version === turnsVersion ? turnsDraft : dialogDraft;
    const {current,measured} = replay(dir,pin);
    check(current.complete && current.origin === 'synthetic');
    const read = name => readFileSync(join(dir,name+'.json'));
    const bytes = read('studio-comparison');
    check(sha256(bytes) === pin);
    const trial = JSON.parse(bytes);
    const worker = read('run'), prior = read('studio-run'), ref = read('reference');
    check(sha256(worker) === trial.baseline.runHash && sha256(prior) === trial.pins.runHash &&
        sha256(ref) === trial.pins.referenceHash);
    const {scenes,...header} = JSON.parse(worker);
    const baseline = JSON.parse(prior).scenes;
    const modules = ['studio-dialog.mjs','studio-meaning.mjs'];
    if (version === turnsVersion) modules.push('studio-turns.mjs');
    const generation = modules.map(file=>sha256(readFileSync(new URL(file,import.meta.url))));
    header.configurationHash = digest([version,trial.generationHash,generation,pin]);
    const changes = [], inventory = [], totals = {srtChanged:0,rows:0,changedRows:0,shifted:0,withReason:0,
        all:transitionCounts(),translated:transitionCounts(),french:transitionCounts(),gaps:0,workerGapMs:0,shiftedGapMs:0,
        speechHintMs:0,unmeasuredMs:0,gapReferenceMs:0,hintReferenceMs:0,hintNegativeMs:0};
    for (const [i,scene] of scenes.entries()) {
        const old = baseline[i], frames = measured[i].frames;
        const {rows,srt} = generate(scene.rows,frames,scene.durationMs);
        const counts = dialogInventory(scene.rows,rows,frames,scene.durationMs);
        for (const key of ['gaps','workerGapMs','shiftedGapMs','speechHintMs','unmeasuredMs','shifted','withReason']) {
            totals[key] += counts[key];
        }
        for (const group of ['all','translated','french']) {
            for (const key of Object.keys(totals[group])) totals[group][key] += counts[group][key];
        }
        totals.rows += rows.length;
        totals.changedRows += rows.filter((r,j)=>digest(r)!==digest(old.rows[j])).length;
        if (srt !== old.srt) totals.srtChanged++;
        const shifted = new Set(rows.filter((r,j)=>r.start !== scene.rows[j].start).map(r=>r.id));
        const annotations = scene.annotations.map(({activity,...rest})=>shifted.has(rest.id) ? rest : {...rest,activity});
        changes.push({...scene,rows,srt,annotations});
        inventory.push(receipt(scene,rows,srt));
    }
    const pack = scenes => Buffer.from(JSON.stringify({...header,scenes}));
    const run = pack(changes), original = pack(inventory);
    const after = evaluateV3(ref,run,original,{
        referenceHash:current.referenceHash,runHash:sha256(run),inventoryHash:sha256(original)
    });
    const refs = indexById(JSON.parse(ref).scenes);
    for (const [i,scene] of scenes.entries()) {
        const gaps = listeningGaps(scene.rows,measured[i].frames,scene.durationMs);
        for (const w of refs.get(scene.id).windows) {
            const overlap = r => Math.max(0,Math.min(w.end,r.end)-Math.max(w.start,r.start));
            const hintMs = gaps.flatMap(g=>g.hints).reduce((n,r)=>n+overlap(r),0);
            if (w.kind === 'negative') totals.hintNegativeMs += hintMs;
            if (w.kind !== 'required') continue;
            totals.gapReferenceMs += gaps.reduce((n,r)=>n+overlap(r),0);
            totals.hintReferenceMs += hintMs;
        }
    }
    return {version,configurationHash:header.configurationHash,scenes:scenes.length,
        baseline:current.totals,after:after.totals,totals,exitCode:after.exitCode};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    try {
        check(process.argv.length === 4 || process.argv.length === 5);
        const result = compareDialog(process.argv[2],process.argv[3].toLowerCase(),process.argv[4]);
        console.log(JSON.stringify(result));
        process.exitCode = result.exitCode;
    } catch {
        console.error('Kein vollständiger synthetischer Vergleich. Prüfsumme und Datenstand prüfen.');
        process.exitCode = 1;
    }
}
