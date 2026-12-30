// Isolated counterfactual for one pair, never a replacement for the worker.
// Only Worker fields and a simulated translation enter this calculation.
import { acousticEvidence, assembleReview, makeDraft, reconcile, validateRows, whisperTiming } from '../subtitle-queue.mjs';
import { check, interval } from '../tools/scene-evidence.mjs';
import { turnsDraft, switchCandidates } from '../tools/studio-turns.mjs';
import { prepareRows } from '../tools/studio-state.mjs';

const duration = 42000;
const coreMs = 20000;
export function edgeTrial(cues,translation) {
    check(Array.isArray(cues) && cues.length===2);
    for (const r of cues) {
        interval(r,duration);
        const mid = (r.start+r.end)/2;
        check([0,coreMs].includes(r.coreStart) && r.start>=Math.max(0,r.coreStart-2000) &&
            r.end<=r.coreStart+coreMs+2000 && typeof r.run==='string' && r.run.length>0 &&
            r.edge===(mid<r.coreStart || mid>=r.coreStart+coreMs));
    }
    check(cues[0].coreStart!==cues[1].coreStart && cues[0].run!==cues[1].run);
    const merged = reconcile(cues);
    // Without a unique merge there is no dropped counterpart to attribute.
    if (merged.length!==1) return {paired:false};
    const [kept] = merged, dropped = cues.find(r=>r.run!==kept.run);
    check(dropped);
    const eligible = !kept.edge && dropped.edge && dropped.mixedAudio===true && !kept.mixedAudio;
    const contained = kept.start<=dropped.start && kept.end>=dropped.end;
    const answer = kept.musicOnly ? {id:kept.id,status:'music',de:''} : validateRows(merged,[translation])[0];
    function project(cue) {
        const worker = assembleReview(cue,answer);
        // This bypasses model calls and speech confirmation. For French
        // controls model a successful audit, matching reread and activity.
        if (worker.status==='foreign') Object.assign(worker,{audit:'ok',speechConfirmed:true});
        const workerSrt = makeDraft([worker],duration);
        const frames = [];
        for (let start=worker.start; start<worker.end; start+=480)
            frames.push({start,end:Math.min(start+480,worker.end),speech:0.93,music:0.02});
        const draft = turnsDraft([worker],frames,duration);
        const rows = prepareRows(draft.rows,duration);
        return {worker,workerSrt,row:rows[0],optional:switchCandidates(rows).length>0,srt:draft.srt};
    }
    const before = project(kept);
    const carry = eligible ? project({...kept,mixedAudio:true}) : before;
    return {paired:true,eligible,contained,before,carry,bounded:contained?carry:before};
}

export const german = Object.freeze({id:1,status:'german',sourceLanguage:'de',de:''});

// Compare listening spans only. These must never become subtitle times.
// Original timing, observed union (unavailable after import) and two seconds
// of extra context. Measure intrusion into independently labelled neighbours.
export function listeningStudy(scenes) {
    const methods = ['retained','union','context'];
    const totals = {};
    for (const {cues,required,neighbor=[]} of scenes) {
        const {paired,before,carry} = edgeTrial(cues,german);
        check(paired && required.length<=1 && neighbor.length<=1);
        for (const r of [...required,...neighbor]) interval(r,duration);
        if (required.length && neighbor.length)
            check(required[0].end<=neighbor[0].start || neighbor[0].end<=required[0].start);
        const row = before.row;
        const spans = {
            retained:{start:row.speechStart,end:row.speechEnd},
            union:{start:Math.min(...cues.map(c=>c.start)),end:Math.max(...cues.map(c=>c.end))},
            context:{start:Math.max(0,row.speechStart-2000),end:Math.min(duration,row.speechEnd+2000)},
        };
        const selection = row.requiresDecision ? 'review' : carry.row.requiresDecision ? 'added' : 'auto';
        const group = totals[selection]??={};
        for (const method of methods) {
            const c=group[method]??={n:0,ms:0,target:0,covered:0,complete:0,missed:0,other:0,otherRows:0};
            const span=spans[method];
            const overlap = r=>Math.max(0,Math.min(span.end,r.end)-Math.max(span.start,r.start));
            c.n++;
            c.ms+=span.end-span.start;
            for (const r of required) {
                c.target+=r.end-r.start;
                c.covered+=overlap(r);
                c.complete+=Number(overlap(r)===r.end-r.start);
                c.missed+=Number(!overlap(r));
            }
            const other=neighbor.reduce((n,r)=>n+overlap(r),0);
            c.other+=other;
            c.otherRows+=Number(other>0);
        }
    }
    return totals;
}

// Attribute neighbouring music by replaying the existing worker rule a
// second time with the worker's own in-segment frame selection. These are
// synthetic scores, not actual output or a generally available input.
export function readCells({windows,start,end,original}) {
    const local = [];
    const cues = windows.map(({coreStart,frames},i)=>{
        const clipLength = coreStart===0 ? 22000 : 24000;
        check(frames.length===Math.floor((clipLength-480)/480) && frames.every((f,k)=>f.ms===(k+1)*480 &&
            [f.speech,f.music].every(v=>Number.isFinite(v) && v>=0 && v<=1)));
        const offset = Math.max(0,coreStart-2000), from=start-offset, to=end-offset;
        const segment = {offsets:{from,to},text:original};
        const clip = {core:coreStart,start:offset,frames};
        const timing = whisperTiming(segment,clip,duration);
        check(timing && timing.start===start && timing.end===end);
        const mid = (timing.start+timing.end)/2;
        const evidence = acousticEvidence(frames.filter(f=>f.ms>=from-240 && f.ms<=to+240),from,to);
        if (evidence.mixedAudio) local.push(String(i));
        return {run:String(i),coreStart,start:timing.start,end:timing.end,
            edge:mid<coreStart || mid>=coreStart+20000,language:'de',original,...timing.evidence};
    });
    const result = edgeTrial(cues,german);
    check(result.paired);
    const edge = cues.find(r=>r.edge);
    check(edge);
    return {cues, result,local:local.includes(edge.run) ? result.carry : result.before};
}
