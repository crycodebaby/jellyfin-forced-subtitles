// Read-only synthetic experiment. Report the fate of the second reading
// separately from the quality of its text and temporal alignment.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, digest, interval, sha256 } from '../tools/scene-evidence.mjs';
import { languageConcerns } from '../tools/studio-language.mjs';
import { meaningWarnings } from '../tools/studio-meaning.mjs';
import { timeContrast } from '../tools/studio-turns.mjs';
import { simulatePair, suspectPair, possibleContinuation } from './studio-following-experiment.mjs';
import { examples as first } from './studio-following-reference.mjs';
import { examples as transfer } from './studio-following-transfer.mjs';
import { examples as punctuation } from './studio-following-punctuation.mjs';

const categories = ['needed','duplicate','spurious','fragment','unknown'];
const textScore = ()=>({ok:0,wrong:0,unknown:0,warnedOk:0,warnedWrong:0,warnedUnknown:0});

export function compareFollowing(cases,hold='audit') {
    // All candidate processing precedes the join with the frozen labels.
    const trials = cases.map(({rows})=>{
        const before=simulatePair(rows), after=simulatePair(rows,hold);
        check(before.merged===after.merged);
        if (after.merged) return {merged:true};
        const raw=after.review[1];
        const warning=languageConcerns(raw).length>0 || meaningWarnings(raw).length>0 || timeContrast(raw);
        return {before,after,warning,lexical:suspectPair(rows),continuation:possibleContinuation(rows)};
    });
    const selection=Object.fromEntries(categories.map(kind=>[kind,{
        cases:0,merged:0,originallyIncluded:0,moved:0,shown:0,flagged:0,lexical:0,continuation:0,
    }]));
    const allText=textScore(), neededText=textScore();
    const timing={targetMs:0,missedMs:0,excessMs:0,displayExtraMs:0,full:0,partial:0,disjoint:0,absent:0};
    let hiddenInFilter=0;
    for (const [i,{expect,meaning,required}] of cases.entries()) {
        check(categories.includes(expect) && ['ok','wrong','unknown'].includes(meaning));
        check(Array.isArray(required) && required.length===Number(expect==='needed'));
        const group=selection[expect], t=trials[i];
        group.cases++;
        if (t.merged) group.merged++;
        else {
            const [a,b]=t.after.decisions;
            group.originallyIncluded+=Number(t.before.decisions[1].include);
            group.moved+=Number(t.before.review[1].status==='overlap' && t.after.review[1].status==='foreign');
            if (b.include) {
                check(!b.reviewed && b.requiresDecision);
                group.shown++;
                group.flagged+=Number(b.flagged);
                group.lexical+=Number(t.lexical);
                group.continuation+=Number(t.continuation);
                if (a.flagged && !a.reviewed && !b.flagged) hiddenInFilter++;
                for (const score of expect==='needed' ? [allText,neededText] : [allText]) {
                    score[meaning]++;
                    if (t.warning) score[{ok:'warnedOk',wrong:'warnedWrong',unknown:'warnedUnknown'}[meaning]]++;
                }
            }
        }
        if (expect!=='needed') continue;
        const [ref]=required;
        interval(ref,42000);
        const length=ref.end-ref.start;
        timing.targetMs+=length;
        if (t.merged || !t.after.decisions[1].include) {
            timing.absent++;
            timing.missedMs+=length;
            continue;
        }
        const row=t.after.decisions[1];
        const covered=Math.max(0,Math.min(ref.end,row.speechEnd)-Math.max(ref.start,row.speechStart));
        timing.missedMs+=length-covered;
        timing.excessMs+=row.speechEnd-row.speechStart-covered;
        timing.displayExtraMs+=row.end-row.speechEnd;
        timing[covered===length?'full':covered?'partial':'disjoint']++;
    }
    return {selection,hiddenInFilter,allText,neededText,timing};
}

export function followingReport() {
    const modules=['../subtitle-queue.mjs','../tools/studio-audio.mjs','../tools/studio-dialog.mjs',
        '../tools/studio-language.mjs','../tools/studio-meaning.mjs','../tools/studio-turns.mjs',
        '../tools/studio-state.mjs','./studio-following-experiment.mjs','./studio-following-report.mjs'];
    const hashes=modules.map(file=>sha256(readFileSync(new URL(file,import.meta.url))));
    const inputs=[first,transfer,punctuation].map(digest);
    const results={};
    const failures=[];
    for (const [key,cases] of Object.entries({first,transfer,punctuation})) {
        const run=compareFollowing(cases);
        const {selection,neededText,timing}=run;
        if (selection.duplicate.shown || selection.spurious.shown || selection.fragment.shown) failures.push(key+'.unwanted');
        if (timing.missedMs) failures.push(key+'.missedTime');
        if (neededText.wrong) failures.push(key+'.wrongTranslation');
        results[key]=run;
    }
    return {version:1,origin:'synthetic',translation:'simulated',hold:'audit',inputs,
        worker:hashes[0],fingerprint:digest([hashes,inputs]),results,failures,exitCode:failures.length?2:0};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
    check(process.argv.length===2);
    const report=followingReport();
    console.log(JSON.stringify(report));
    process.exitCode=report.exitCode;
}
