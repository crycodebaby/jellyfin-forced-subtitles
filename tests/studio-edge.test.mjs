import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assembleReview, loadCheckpoint, makeDraft, reconcile, saveCheckpoint, validateRows } from '../subtitle-queue.mjs';
import { edgeTrial, german, listeningStudy, readCells } from './studio-edge-experiment.mjs';
import { edgeReport, scorePairs } from './studio-edge-report.mjs';
import { examples as first } from './studio-edge-reference.mjs';
import { examples as transfer } from './studio-edge-transfer.mjs';
import { examples as alignment } from './studio-edge-alignment.mjs';
import { examples as cells } from './studio-edge-cells.mjs';
import { turnsDraft } from '../tools/studio-turns.mjs';

const report = edgeReport();
const counts = c=>[c.full,c.partial,c.offTarget,c.noReview,c.negativeReviews,c.coveredMs,c.reviewMs];

test('count added checks of negative scenes separately from correctly located reviews',()=>{
    assert.equal(report.exitCode,2);
    assert.deepEqual(report.carryFailures,['first.extraNegativeReviews','transfer.extraNegativeReviews',
        'transfer.extraOffTargetReviews','alignment.extraNegativeReviews','alignment.extraOffTargetReviews',
        'french.lostCorrectDrafts']);
    for (const [result,reference,baseline,carry] of [
        [report.first, 5780, [10,0,0,4,9,4740,26480],[13,0,0,1,13,5560,35920]],
        [report.transfer,5320,[3,1,1,8,5,1570,16660],[5,4,2,2,11,3270,29540]],
        [report.alignment,2280,[2,1,2,5,2,610,6580],[3,1,5,1,5,850,11550]],
    ]) {
        assert.equal(result.requiredMs,reference);
        assert.deepEqual(counts(result.before),baseline);
        assert.deepEqual(counts(result.carry),carry);
        assert.deepEqual(result.bounded,result.before);
        for (const c of [result.before,result.carry]) {
            assert.equal(c.noReview+c.offTarget,c.missed);
            assert.equal(c.full+c.partial+c.missed,result.positive);
            assert.equal(c.full+c.partial+c.offTarget,c.positiveReviews);
            assert.equal(c.optional+c.shifted+c.subtitles,0);
        }
    }
});

test('the reference is not observable from identical inputs, no reordering or extra credit for optional cases',()=>{
    const [a,b]=transfer;
    assert.deepEqual(a.cues,b.cues);
    assert.notEqual(a.required.length,b.required.length);
    for (const {cues} of [...first,...transfer,...alignment]) {
        const original=structuredClone(cues);
        const trial=edgeTrial(cues,german);
        assert.deepEqual(trial,edgeTrial([...cues].reverse(),german));
        assert.deepEqual(cues,original);
        assert.equal(trial.carry.worker.original,trial.before.worker.original);
        assert.equal(trial.carry.worker.run,trial.before.worker.run);
        assert.equal(trial.before.srt,trial.carry.srt);
    }
    const already = edgeTrial(a.cues.map(r=>({...r,original:'Au revoir.'})),german);
    assert.equal(already.before.optional,true);
    assert.equal(already.carry.row.requiresDecision,true);
    assert.equal(already.carry.optional,false);
});

test('reject bad geometry, ambiguous evidence, missing targets and duplicate time accounting',()=>{
    const [a,b]=transfer[0].cues;
    for (const cues of [[a],[a,b,b],[a,{...b,run:a.run}],[a,{...b,edge:!b.edge}],[a,{...b,start:17500}]])
        assert.throws(()=>edgeTrial(cues,german));
    const mismatch=[a,{...b,original:'Andere Worte.'}];
    assert.deepEqual(edgeTrial(mismatch,german),{paired:false});
    assert.throws(()=>scorePairs([{cues:mismatch,required:[]}]));
    assert.throws(()=>scorePairs([{cues:[a,b]}]));
    assert.throws(()=>scorePairs([{cues:[a,b],required:[null]}]));
    const one=alignment.find(x=>x.required.length);
    assert.throws(()=>listeningStudy([{...one,neighbor:one.required}]));
    assert.throws(()=>listeningStudy([{...one,required:[...one.required,...one.required]}]));
});

test('a wider listening window captures more target speech but also the next conversation',()=>{
    const {review,added,auto}=report.listening;
    assert.equal(review.retained.n+added.retained.n+auto.retained.n,alignment.length);
    assert.deepEqual(added.retained,{n:7,ms:4970,target:970,covered:240,complete:1,missed:3,other:480,otherRows:3});
    assert.deepEqual(added.union,{n:7,ms:7730,target:970,covered:840,complete:3,missed:0,other:1370,otherRows:7});
    assert.deepEqual(added.context,{n:7,ms:32970,target:970,covered:970,complete:4,missed:0,other:2580,otherRows:7});
    assert.equal(added.retained.ms,report.alignment.carry.reviewMs-report.alignment.before.reviewMs);
    assert.equal(added.retained.covered,report.alignment.carry.coveredMs-report.alignment.before.coveredMs);
});

test('a cue can be marked mixed solely because of music outside the segment',()=>{
    const result=report.cells;
    assert.deepEqual(counts(result.before),[0,0,0,12,1,0,950]);
    assert.deepEqual(counts(result.carry),[1,0,0,11,1,420,1430]);
    assert.deepEqual(result.bounded,result.carry);
    assert.deepEqual(result.local,result.before);
    const observed=({windows,start,end,original})=>({windows,start,end,original});
    assert.deepEqual(observed(cells[18]),observed(cells[19]));
    assert.notEqual(cells[18].required.length,cells[19].required.length);
    const mixed=observed(cells[3]);
    const reading=readCells(mixed);
    assert.equal(reading.result.eligible,true);
    assert.equal(reading.local.row.requiresDecision,false);
    // Keep transcript and times fixed. The same added check survives
    // removing the speech signal, but disappears with the music signal.
    const change = transform => {
        const windows = mixed.windows.map(w=>({...w,frames:w.frames.map(transform)}));
        return readCells({...mixed,windows}).result.carry.row.requiresDecision;
    };
    assert.equal(change(f=>({...f,speech:0.015})),true);
    assert.equal(change(f=>({...f,music:0.025})),false);
    assert.equal(change((f,i,frames)=>({...f,music:frames[i-1]?.music??0.025})),true);
    const incomplete=structuredClone(mixed);
    incomplete.windows[0].frames.pop();
    assert.throws(()=>readCells(incomplete));
    // A counterexample using real worker geometry and only adjacent music.
    const windows = [0,20000].map(coreStart=>{
        const offset=Math.max(0,coreStart-2000);
        const frames=[];
        for (let ms=480;ms+480<=coreStart+22000-offset;ms+=480) {
            const t=offset+ms;
            frames.push({ms,speech:0.16,music:t>=17000 && t<19500 ? 0.9 : 0.01});
        }
        return {coreStart,frames};
    });
    const negative = readCells({windows,start:20000,end:20800,original:'Weiter.'});
    assert.equal(negative.result.before.row.requiresDecision,false);
    assert.equal(negative.result.carry.row.requiresDecision,true);
    assert.equal(negative.local.row.requiresDecision,false);
});

test('removing every proposed subtitle also removes good translations and leaves bad text unchanged',()=>{
    for (const [label,total] of [['clear',24],['review',24],['unknown',6]]) {
        assert.deepEqual(report.french.before[label],{total,worker:total,studio:total,review:total,shifted:0});
        assert.deepEqual(report.french.carry[label],{total,worker:0,studio:0,review:total,shifted:0});
    }
});

test('holding a previously accepted cue can silently promote the next overlapping translation',()=>{
    const core={run:'a',language:'fr',original:'Oui.',start:19400,end:20250,coreStart:0,edge:false};
    const edge={...core,end:20050,run:'b',coreStart:20000,edge:true,mixedAudio:true};
    const next={run:'b',language:'fr',original:'Non.',start:20050,end:21000,coreStart:20000,edge:false};
    const frames=Array.from({length:10},(_,i)=>({start:18000+480*i,end:18000+480*(i+1),speech:0.93,music:0.02}));
    const run=carry=>{
        const cues=reconcile([core,edge,next]);
        assert.equal(cues.length,2);
        if (carry) cues[0].mixedAudio=edge.mixedAudio;
        const answers=validateRows(cues,cues.map(c=>({id:c.id,de:c.id===1?'Ja.':'Nein.',status:'foreign',sourceLanguage:'fr'})));
        const rows=cues.map((cue,i)=>assembleReview(cue,answers[i]));
        // As in the worker, only candidates still foreign before makeDraft
        // enter the (here simulated) audit and speech checks.
        for (const row of rows) {
            if (row.status==='foreign') Object.assign(row,{audit:'ok',speechConfirmed:true});
        }
        const blocks=makeDraft(rows,42000);
        const draft=turnsDraft(rows,frames,42000);
        assert.equal(blocks.length,1);
        assert.equal(draft.srt.trim().split('\n').at(-1),blocks[0].split('\n').at(-1));
        return draft.rows.map(r=>r.status);
    };
    assert.deepEqual(run(false),['foreign','overlap']);
    assert.deepEqual(run(true),['unclear','foreign']);
});

test('restart preserves both raw readings, stale cache is not a valid translation of a changed cue',t=>{
    const dir=mkdtempSync(join(realpathSync.native(tmpdir()),'edge-qa-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const {cues}=transfer[0], merged=reconcile(cues);
    const path=join(dir,'responses.json');
    const changed=[{...merged[0],mixedAudio:true}];
    const request = rows=>rows.map(({id,language,original})=>({id,language,original}));
    assert.deepEqual(request(merged),request(changed));
    const key=rows=>[22,'simulated','test-only',rows];
    saveCheckpoint(path,key(merged),[german]);
    assert.equal(loadCheckpoint(path,key(changed)),null);
    const restored=cues.map(c=>{
        const file=join(dir,c.run+'.json');
        saveCheckpoint(file,file,[c]);
        return loadCheckpoint(file,file)[0];
    });
    assert.deepEqual(edgeTrial(restored,loadCheckpoint(path,key(merged))[0]),edgeTrial(cues,german));
    writeFileSync(path,'{"rows":');
    assert.equal(loadCheckpoint(path,key(merged)),null);
});
