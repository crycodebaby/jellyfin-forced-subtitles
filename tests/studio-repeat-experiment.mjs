// Synthetic counterfactuals for two identical readings across a 20 s boundary.
// No labels, reference intervals, files, service requests or publication path.
import { applyAudit, assembleReview, auditRows, confirmSpeech, hasAudibleSamples,
    makeDraft, markRepetitions, reconcile, validateRows } from '../subtitle-queue.mjs';
import { check, interval } from '../tools/scene-evidence.mjs';
import { prepareRows } from '../tools/studio-state.mjs';
import { turnsDraft, timeContrast } from '../tools/studio-turns.mjs';
import { languageConcerns } from '../tools/studio-language.mjs';
import { meaningWarnings } from '../tools/studio-meaning.mjs';

const duration = 42000;
const confidence = { language:'fr', wordConfidence:.95, languageProbability:.95 };
export const methods = ['current','separate','split','exclusive','late','inside'];
export const controls = ['normal','delayed','empty','cluster','noVoice','music','mute','auditHold',
    'newHold','newSilent','firstHold','secondHold'];

export function observation({original,de,readings}) {
    check(typeof original === 'string' && original.trim() && typeof de === 'string' && de.trim());
    check(Array.isArray(readings) && readings.length <= 3);
    const signals = Array.from(readings, pair => {
        check(Array.isArray(pair) && pair.length === 2);
        return interval({start:pair[0],end:pair[1]},duration);
    });
    return { original, de, signals };
}

function shortReadings({signals,original}, offset, control) {
    if (control === 'empty') return [];
    const delay = control === 'delayed' ? 480 : 0;
    // Keep only whole readings within the actually requested four seconds.
    const rows = signals.map(({start,end})=>({original,...confidence,start:start+delay,end:end+delay}))
        .filter(row=>row.start >= offset && row.end <= offset+4000).sort((a,b)=>a.start-b.start);
    if (control === 'cluster' && rows.length > 1) {
        return [{...rows[0],end:Math.max(...rows.map(r=>r.end)),original:rows.map(r=>r.original).join(' ')}];
    }
    return rows;
}

// The same probe must supply two discrete locations. Never pool repeated
// cache hits, split one text block, invent token times or bypass a hold.
function proposeSplit(kept, other, readings, exclusive) {
    if (kept.status !== 'foreign' || !kept.speechConfirmed || readings.length !== 2) return null;
    const [first,second] = readings;
    if (first.end > second.start || !confirmSpeech(kept,[first]) || !confirmSpeech(other,[second])) return null;
    if (exclusive && (confirmSpeech(other,[first]) || confirmSpeech(kept,[second]))) return null;
    return readings;
}

// Each newly proposed interval is a counterfactual. Run a fresh mock
// translation, audit and level check. Never transfer an earlier verdict,
// speech confirmation, run ID or model receipt to a proposed replacement.
function mockReview(cues,de,control,hypothesis=false) {
    const answers = validateRows(cues,cues.map(({id})=>({id,status:'foreign',sourceLanguage:'fr',de})));
    const review = cues.map((cue,i)=>assembleReview(cue,answers[i]));
    const candidates = review.filter(row=>row.status==='foreign');
    const held = id => control==='auditHold' || (hypothesis && (control==='newHold' ||
        (control==='firstHold' && id===1) || (control==='secondHold' && id===2)));
    const audits = auditRows(candidates,candidates.map(({id})=>({id,verdict:held(id)?'uncertain':'ok'})));
    const muted = control==='mute' || (hypothesis && control==='newSilent');
    for (const [i,row] of candidates.entries()) {
        applyAudit(row,audits[i].verdict);
        if (row.status==='foreign' && !hasAudibleSamples(Buffer.alloc((row.end-row.start)*32,muted?0:1))) {
            row.status='unclear';
            row.reason='Kein ausreichendes Tonsignal im erkannten Zeitraum. Gegenhören.';
        }
    }
    return review;
}

export function simulateRepeat(input, {method='current', shift=0, control='normal'}={}) {
    check(methods.includes(method) && controls.includes(control) && [-10,0,10].includes(shift));
    const { original, de } = input;
    const pair = [[18500,20400],[19700+shift,21100]].map(([start,end],i)=>({
        ...confidence, original,start,end,edge:false,coreStart:i*20000,run:String(i),id:i+1,
    }));
    const cues = method === 'separate' ? pair : reconcile(pair);
    markRepetitions(cues);
    const review = mockReview(cues,de,control);
    const probes = new Map();
    for (const row of review) {
        if (row.status !== 'foreign') continue;
        // Exactly one offset per candidate for these short cues, away from both film ends.
        const offset = Math.floor((row.start+row.end)/2)-2000;
        if (!probes.has(offset)) probes.set(offset,shortReadings(input,offset,control));
        row.speechConfirmed = confirmSpeech(row,probes.get(offset));
        if (!row.speechConfirmed) {
            row.status='unclear';
            row.reason='Kurze Gegenprobe bestätigt Sprache oder Wortlaut nicht. Gegenhören.';
        }
    }
    makeDraft(review,duration);
    const readings = probes.values().next().value ?? [];
    let alternative = null, late = false;
    if (cues.length===1 && (method==='split' || method==='exclusive')) {
        alternative = proposeSplit(review[0],pair[1],readings,method==='exclusive');
    }
    // Test a single late response without opening a second probe. Retain the
    // held first row. Do not copy its timing or assume that it was correct.
    if (method==='late' && cues.length===1 && review[0].speechConfirmed===false &&
        readings.length===1 && readings[0].start>=review[0].end && confirmSpeech(pair[1],readings)) {
        late = true;
        alternative = readings;
    }
    // A single, shorter reading inside the candidate may locate a call
    // more precisely, but it can also belong to a different speaker.
    if (method==='inside' && cues.length===1 && review[0].status==='foreign' &&
        review[0].speechConfirmed && readings.length===1 && readings[0].original===original &&
        readings[0].start>=review[0].start && readings[0].end<=review[0].end &&
        readings[0].end-readings[0].start<review[0].end-review[0].start) {
        alternative = readings;
    }
    const frames = Array.from({length:24},(_,i)=>({start:14400+480*i,end:14880+480*i,
        speech:['music','noVoice'].includes(control) ? .02 : .93, music:control==='music' ? .94 : .02}));
    let rows = review;
    if (alternative) {
        const proposed = mockReview(alternative.map((reading,i)=>({
            ...reading,id:i+(late?2:1),hypothetical:true,
        })),de,control,true);
        rows = late ? [...structuredClone(review),...proposed] : proposed;
        makeDraft(rows,duration);
    }
    let draft = turnsDraft(rows,frames,duration);
    // A replacement is all-or-nothing. The original goes through the same
    // Studio checks; returning to it must never override an earlier hold.
    const fallback = !!alternative && draft.rows.some(r=>r.hypothetical && r.status!=='foreign');
    if (fallback) {
        rows = review;
        draft = turnsDraft(review,frames,duration);
    }
    const decisions = prepareRows(draft.rows,duration);
    check(decisions.every(d=>!d.include || (d.requiresDecision && !d.reviewed)));
    const warnings = rows.map(r=>languageConcerns(r).length>0 || meaningWarnings(r).length>0 || timeContrast(r));
    const hypothetical = rows.filter(r=>r.hypothetical);
    check(hypothetical.every(r=>r.speechConfirmed===undefined && r.run===undefined));
    return { merged:cues.length===1, split:alternative?.length===2, late, fallback, offsets:[...probes.keys()],
        hypotheticalIds:hypothetical.map(r=>r.id), decisions, warnings };
}
