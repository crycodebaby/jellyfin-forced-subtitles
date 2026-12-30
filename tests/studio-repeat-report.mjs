// Repeatable local diagnostics. The CLI has no input paths and emits no dialogue.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, digest, sha256 } from '../tools/scene-evidence.mjs';
import { speechAssignment, pairTiming, timingLimits } from '../tools/studio-assignment.mjs';
import { observation, simulateRepeat, methods, controls } from './studio-repeat-experiment.mjs';
import { examples as first } from './studio-repeat-reference.mjs';
import { examples as hard } from './studio-repeat-hard.mjs';
import { examples as late } from './studio-repeat-late.mjs';
import { examples as inside } from './studio-repeat-inside.mjs';

const duration = 42000;
const kinds = ['two','one','german','music','noise','silent','unknown'];
function evaluate(item, result) {
    const {required,kind,meaning} = item;
    check(kinds.includes(kind) && ['ok','wrong','unknown'].includes(meaning));
    check(Array.isArray(required) && required.length === (kind==='two'?2:kind==='one'?1:0));
    const refs = Array.from(required,pair=>{
        check(Array.isArray(pair) && pair.length===2);
        return {start:pair[0],end:pair[1]};
    });
    if (refs.length===2) check(refs[0].start < refs[1].start);
    const proposals = result.decisions.filter(r=>r.include);
    const decisions = result.decisions.filter(r=>r.requiresDecision && !r.reviewed).length;
    const counts = { cases:1, merged:+result.merged, split:+result.split, late:+result.late, fallback:+result.fallback,
        decisions, probes:result.offsets.length,
        flaggedOpen:result.decisions.filter(r=>r.flagged && !r.reviewed).length,
        outsideFilter:proposals.filter(r=>!r.flagged).length, outsideWrong:0, outsideOpen:0,
        outsideExtra:0, outsideUnresolved:0,
        hypothetical:result.hypotheticalIds.length,
        hypotheticalDrafts:proposals.filter(r=>result.hypotheticalIds.includes(r.id)).length,
        rawWrong:+(meaning==='wrong'), rawOk:+(meaning==='ok'), rawOpen:+(meaning==='unknown'),
        held:decisions-proposals.length, unknownCases:+(kind==='unknown'), unknownDrafts:0, both:0, second:0,
        short:0, shortAssigned:0, addedReadingMs:0, ok:0, wrong:0, meaningOpen:0, warnedWrong:0, warnedOk:0,
        aligned:0, alignedOk:0, alignedWrong:0, undercoverage:0, overhang:0, offset:0 };
    if (kind==='unknown') {
        counts.unknownDrafts = proposals.length;
        counts.outsideUnresolved = counts.outsideFilter;
        return {counts,links:[]};
    }
    const speech = proposals.map(r=>({start:r.speechStart,end:r.speechEnd}));
    const { summary,links,proposalStates } = speechAssignment(refs,speech,duration);
    for (const [j,proposal] of proposals.entries()) {
        if (proposal.flagged) continue;
        if (proposalStates[j]==='extra') counts.outsideExtra++;
        else if (proposalStates[j]==='ambiguous') counts.outsideUnresolved++;
        else if (meaning!=='ok') counts[meaning==='wrong'?'outsideWrong':'outsideOpen']++;
    }
    counts.addedReadingMs = proposals.reduce((n,r)=>n+r.end-r.speechEnd,0);
    counts.both = +(summary.unique===2);
    counts.second = +(links[1]?.state==='unique');
    for (const [i,link] of links.entries()) {
        const short = refs[i].end-refs[i].start<=1000;
        counts.short += +short;
        if (link.state!=='unique') continue;
        counts.shortAssigned += +short;
        const timing = pairTiming(refs[i],speech[link.proposal],duration);
        counts.undercoverage += +!timing.coversReference;
        counts.overhang += +!timing.coversProposal;
        counts.offset += +!timing.boundaries;
        counts.aligned += +timing.aligned;
        counts.alignedOk += +(timing.aligned && meaning==='ok');
        counts.alignedWrong += +(timing.aligned && meaning==='wrong');
        const warned = result.warnings[result.decisions.indexOf(proposals[link.proposal])];
        counts[meaning==='unknown'?'meaningOpen':meaning]++;
        if (warned && meaning!=='unknown') counts[meaning==='ok'?'warnedOk':'warnedWrong']++;
    }
    return {counts:{...counts,...summary},links};
}

const sum = (totals,counts)=>{
    for (const [key,value] of Object.entries(counts)) totals[key]=(totals[key]??0)+value;
    return totals;
};

export function compareRepeats(cases, settings={}) {
    check(Array.isArray(cases) && cases.length && cases.every(item=>typeof item.id==='string' && item.id.trim()) &&
        new Set(cases.map(item=>item.id)).size===cases.length);
    check(settings.method===undefined || methods.includes(settings.method));
    // Keep references out of both runs, including the choice of perturbations.
    const trials = cases.map(item=>{
        const input = observation(item);
        const before = simulateRepeat(input,{...settings,method:'current'});
        const after = settings.method && settings.method!=='current' ? simulateRepeat(input,settings) : before;
        return {before,after};
    });
    const delta = {gained:0,lost:0,gainedUniqueMs:0,lostUniqueMs:0,lessMissed:0,moreMissed:0,moreExtra:0,extraDecisions:0};
    const byKind = Object.fromEntries(kinds.map(kind=>[kind,{}]));
    const all = {};
    for (const [i,item] of cases.entries()) {
        const {before,after} = trials[i];
        const {counts:a,links:left} = evaluate(item,before), {counts:b,links:right} = evaluate(item,after);
        sum(byKind[item.kind],b);
        sum(all,b);
        delta.extraDecisions += b.decisions-a.decisions;
        if (item.kind==='unknown') continue;
        // A new hit at the expense of another utterance is not a draw.
        // Per-utterance differences credit only unambiguous assignments.
        for (const [j,old] of left.entries()) {
            const next = right[j];
            delta.gained += +(next.state==='unique' && old.state!=='unique');
            delta.lost += +(old.state==='unique' && next.state!=='unique');
            const diff = (next.sharedMs??0)-(old.sharedMs??0);
            delta.gainedUniqueMs += Math.max(0,diff);
            delta.lostUniqueMs += Math.max(0,-diff);
        }
        delta.lessMissed += Math.max(0,a.missedMs-b.missedMs);
        delta.moreMissed += Math.max(0,b.missedMs-a.missedMs);
        delta.moreExtra += Math.max(0,b.extra-a.extra);
    }
    return {all,byKind,delta};
}

export function repeatReport() {
    const files = ['../subtitle-queue.mjs','../tools/studio-state.mjs','../tools/studio-audio.mjs',
        '../tools/studio-turns.mjs','../tools/studio-dialog.mjs','../tools/studio-language.mjs',
        '../tools/studio-meaning.mjs','../tools/scene-evidence.mjs','../tools/scene-matching.mjs',
        '../tools/studio-assignment.mjs','./studio-repeat-experiment.mjs','./studio-repeat-report.mjs'];
    const hashes = files.map(file=>sha256(readFileSync(new URL(file,import.meta.url))));
    const inputs = [first,hard,late,inside].map(digest);
    const results = {}, failures = [], totals = {};
    for (const [name,cases] of Object.entries({first,hard,late,inside})) {
        const runs = results[name] = {};
        for (const method of methods) {
            const main = compareRepeats(cases,{method});
            const changes = {};
            const contrast = settings=>{
                const {all,byKind,delta} = compareRepeats(cases,{method,...settings});
                const negative = Object.fromEntries(['german','music','noise','silent'].map(k=>[k,byKind[k].extra]));
                return {...all,negative,delta};
            };
            for (const shift of [-10,10]) changes[shift]=contrast({shift});
            for (const control of controls.slice(1)) changes[control]=contrast({control});
            runs[method] = {...main,changes};
            const overall = totals[method] ??= {all:{},delta:{},negative:{}};
            sum(overall.all,main.all);
            sum(overall.delta,main.delta);
            for (const kind of ['german','music','noise','silent']) {
                sum(overall.negative,{[kind]:main.byKind[kind].extra});
            }
            const {all} = main;
            for (const key of ['missing','ambiguous','extra','missedMs','excessMs','offset','rawWrong','wrong','meaningOpen','unknownDrafts']) {
                if (all[key]) failures.push([name,method,key]);
            }
        }
    }
    return {version:1,origin:'synthetic',translation:'simulated',hypothesisChecks:'mock-only-no-independent-confirmation',
        timingLimits,semanticApproval:false,totals,
        inputs,worker:hashes[0],
        fingerprint:digest([hashes,inputs]),results,failures,exitCode:failures.length?2:0};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
    check(process.argv.length===2);
    const report = repeatReport();
    console.log(JSON.stringify(report));
    process.exitCode = report.exitCode;
}
