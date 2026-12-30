// Fixed, synthetic input only. Output contains totals and hashes, no rows.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { check, digest, interval, sha256 } from '../tools/scene-evidence.mjs';
import { edgeTrial, german, listeningStudy, readCells } from './studio-edge-experiment.mjs';
import { examples as first } from './studio-edge-reference.mjs';
import { examples as transfer } from './studio-edge-transfer.mjs';
import { examples as alignment } from './studio-edge-alignment.mjs';
import { examples as cells } from './studio-edge-cells.mjs';
import { examples as translations } from './studio-aspect-transfer.mjs';

// Each scene contains at most one foreign utterance. Do not equate opening a
// row with locating the utterance, let alone recovering a correct translation.
export function scorePairs(examples,{fromCells=false}={}) {
    const trials = examples.map(({cues,windows,start,end,original})=>{
        if (!fromCells) return edgeTrial(cues,german);
        const {result,local} = readCells({windows,start,end,original});
        return {...result,local};
    });
    const methods = ['before','carry','bounded'];
    if (fromCells) methods.push('local');
    const totals = {positive:0,negative:0,requiredMs:0,eligible:0};
    for (const method of methods) totals[method] = {
        positiveReviews:0,negativeReviews:0,full:0,partial:0,offTarget:0,noReview:0,missed:0,
        reviewMs:0,coveredMs:0,shifted:0,subtitles:0,optional:0,
    };
    for (const [i,{required}] of examples.entries()) {
        const trial = trials[i];
        check(trial.paired && Array.isArray(required) && required.length<=1);
        if (trial.eligible) totals.eligible++;
        const [ref] = required;
        if (required.length) {
            interval(ref,42000);
            totals.positive++;
            totals.requiredMs+=ref.end-ref.start;
        } else totals.negative++;
        for (const method of methods) {
            const {row,optional,srt} = trial[method], c = totals[method];
            if (optional) c.optional++;
            if (srt || row.include) c.subtitles++;
            const prior = trial.before.row;
            if (row.start!==prior.start || row.end!==prior.end) c.shifted++;
            if (!row.requiresDecision) {
                if (ref) { c.noReview++; c.missed++; }
                continue;
            }
            c.reviewMs+=row.speechEnd-row.speechStart;
            if (!ref) { c.negativeReviews++; continue; }
            c.positiveReviews++;
            const overlap = Math.max(0,Math.min(ref.end,row.speechEnd)-Math.max(ref.start,row.speechStart));
            c.coveredMs+=overlap;
            if (!overlap) { c.offTarget++; c.missed++; }
            else if (overlap===ref.end-ref.start) c.full++;
            else c.partial++;
        }
    }
    return totals;
}

// Give both observations the same French text and put mixedAudio solely
// on the discarded edge. Never pass the translation verdict to the trial.
export function frenchStress(examples) {
    const outcomes = examples.map(({language,original,de})=>{
        const core={coreStart:20000,run:'b',start:19500,end:21800,edge:false,language,original};
        const edge={...core,run:'a',coreStart:0,edge:true,mixedAudio:true};
        const trial = edgeTrial([core,edge],{id:1,status:'foreign',sourceLanguage:language,de});
        check(trial.eligible && trial.contained);
        return trial;
    });
    const stats = {before:{},carry:{}};
    for (const [i,{expect,de,original}] of examples.entries()) {
        for (const [method,groups] of Object.entries(stats)) {
            const {row,srt,workerSrt} = outcomes[i][method];
            check(row.de===de && row.original===original);
            const c=groups[expect]??={total:0,worker:0,studio:0,review:0,shifted:0};
            c.total++;
            c.worker+=Number(workerSrt.length>0);
            c.studio+=Number(!!srt);
            c.review+=Number(row.requiresDecision);
            c.shifted+=Number(row.start!==19500 || row.end!==21800);
        }
    }
    return stats;
}

export function edgeReport() {
    const files = ['../subtitle-queue.mjs','../tools/studio-audio.mjs','../tools/studio-language.mjs',
        '../tools/studio-meaning.mjs','../tools/studio-dialog.mjs','../tools/studio-turns.mjs',
        '../tools/studio-state.mjs','./studio-edge-experiment.mjs','./studio-edge-report.mjs'];
    const hashes = files.map(file=>sha256(readFileSync(new URL(file,import.meta.url))));
    const inputs = [first,transfer,alignment,cells,translations].map(digest);
    const report = {version:1,origin:'synthetic',translation:'simulated',worker:hashes[0],
        fingerprint:digest([hashes,inputs]),inputs,
        first:scorePairs(first),transfer:scorePairs(transfer),alignment:scorePairs(alignment),
        cells:scorePairs(cells,{fromCells:true}),listening:listeningStudy(alignment),
        french:frenchStress(translations)};
    const reasons=[];
    for (const group of ['first','transfer','alignment','cells']) {
        const {before,carry}=report[group];
        if (carry.negativeReviews>before.negativeReviews) reasons.push(group+'.extraNegativeReviews');
        if (carry.offTarget>before.offTarget) reasons.push(group+'.extraOffTargetReviews');
    }
    if (report.french.carry.clear.studio<report.french.before.clear.studio) reasons.push('french.lostCorrectDrafts');
    return {...report,carryFailures:reasons,exitCode:reasons.length ? 2 : 0};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
    check(process.argv.length===2);
    const report=edgeReport();
    console.log(JSON.stringify(report));
    process.exitCode=report.exitCode;
}
