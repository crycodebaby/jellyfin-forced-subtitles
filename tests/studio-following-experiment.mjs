// Frozen synthetic translations and rereads. Neither references nor
// verdicts about the real need for the second cue enter this simulation.
import { applyAudit, assembleReview, auditRows, confirmSpeech, hasAudibleSamples, makeDraft,
    reconcile, validateRows } from '../subtitle-queue.mjs';
import { interval, check } from '../tools/scene-evidence.mjs';
import { turnsDraft } from '../tools/studio-turns.mjs';
import { prepareRows } from '../tools/studio-state.mjs';

const duration=42000;
const activity = Array.from({length:50},(_,i)=>({start:9600+i*480,end:10080+i*480,speech:0.93,music:0.02}));

export function simulatePair(rows,hold='none') {
    check(rows.length===2 && ['none','audit','confidence','reread'].includes(hold));
    const input=rows.map(({start,end,original},i)=>{
        interval({start,end},duration);
        const mid=(start+end)/2;
        check(start>=18000 && end<=22000 && (i===0?mid<20000:mid>=20000));
        return {start,end,original,coreStart:i*20000,run:String(i),edge:false,language:'fr',
            languageProbability:0.95,wordConfidence:0.95};
    });
    check(input[0].start<input[1].start && input[1].start<input[0].end);
    const cues = reconcile(input);
    if (cues.length===1) return {merged:true};
    if (hold==='confidence') cues[0].wordConfidence=0.69;
    const answers=validateRows(cues,rows.map(({de},i)=>({id:i+1,de,sourceLanguage:'fr',status:'foreign'})));
    const review=cues.map((cue,i)=>assembleReview(cue,answers[i]));
    const candidates=review.filter(r=>r.status==='foreign');
    const audits=auditRows(candidates,candidates.map(({id})=>({id,verdict:hold==='audit'&&id===1?'uncertain':'ok'})));
    candidates.forEach((r,i)=>applyAudit(r,audits[i].verdict));
    // Simulated audible signal and a verbatim short-window reading. Only the
    // negative reread control differs, solely for the earlier row.
    for(const row of review) {
        if (row.status!=='foreign') continue;
        const {language,original,start,end}=row;
        // A level-positive control only. No PCM from files or a model.
        check(hasAudibleSamples(Buffer.alloc((end-start)*32,1)));
        const reading = {language,original,start,end,wordConfidence:0.95,languageProbability:0.95};
        row.speechConfirmed=confirmSpeech(row,hold==='reread'&&row.id===1?[]:[reading]);
        if(!row.speechConfirmed) {
            row.status='unclear';
            row.reason='Kurze Gegenprobe bestätigt Sprache oder Wortlaut nicht. Gegenhören.';
        }
    }
    const workerSrt=makeDraft(review,duration);
    const studio=turnsDraft(review,activity,duration);
    const decisions=prepareRows(studio.rows,duration);
    return {merged:false,review,workerSrt,studio,decisions};
}

// Candidate for comparison only. Never infer that overlap alone implies
// duplicate speech. Try lexical containment and a syntactic continuation.
const words = s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const contains = (full,part)=>!!part && (' '+full+' ').includes(' '+part+' ');
export function suspectPair([a,b]) {
    const repeated = ['original','de'].some(key=>{
        const first=words(a[key]),second=words(b[key]);
        return contains(first,second)||contains(second,first);
    });
    const continued = /[,，:]$/u.test(a.original.trim()) || /[,，:]$/u.test(a.de.trim());
    return repeated || (continued && /^\p{Ll}/u.test(b.de.trim()));
}

// Separate punctuation challenge, fixed before examining its own control set.
export function possibleContinuation([a,b]) {
    const unfinished = s=>/(?:[,，:…]|\.{3})$/u.test(s.trim());
    const joins = s=>/^(?:…|\.{3}|\p{Ll})/u.test(s.trim());
    return (unfinished(a.original) || unfinished(a.de)) && (joins(b.de) || joins(b.original));
}
