import test from 'node:test';
import assert from 'node:assert/strict';
import {examples as embedded} from './studio-embedded-reference.mjs';
import {activityRegions,frenchTurn} from './studio-embedded-experiment.mjs';
import {dialogDraft} from '../tools/studio-dialog.mjs';
import {prepareRows} from '../tools/studio-state.mjs';
import {phraseTurn,switchCandidates,turnsDraft} from '../tools/studio-turns.mjs';
import {listeningGaps} from '../tools/studio-dialog-report.mjs';
import { examples as switches } from './studio-switch-reference.mjs';
import { examples as transfer } from './studio-switch-transfer.mjs';
import { assembleReview, reconcile } from '../subtitle-queue.mjs';

function measureScenes(scenes) {
    const totals = {german:[0,0,0,0,0,0],music:[0,0,0,0,0,0]};
    const focus = {positive:0,negative:0,regions:0,empty:0,span:0,hint:0,reference:0,hit:0};
    const offsets = [];
    const coverage = {utterances:0,omitted:0,uncoveredMs:0,referenceMs:0,short:0,shortOmitted:0,signalMissMs:0};
    for (const {durationMs,rows,frames,required} of scenes) {
        const base = dialogDraft(rows,frames,durationMs);
        const next = turnsDraft(rows,frames,durationMs);
        assert.equal(base.srt,'');
        assert.equal(next.srt,base.srt);
        assert.deepEqual(next.rows,base.rows);
        assert.deepEqual(listeningGaps(rows,frames,durationMs),[]);
        const decisions = prepareRows(next.rows,durationMs);
        assert.equal(decisions.length,1);
        assert.deepEqual(switchCandidates(decisions),[]);
        const mandatory = decisions[0].requiresDecision;
        const regions = activityRegions(rows[0],frames);
        assert.ok(regions);
        const dt = r => r.end-r.start;
        const ms = ranges => ranges.reduce((n,r)=>n+dt(r),0);
        const overlap = (a,b) => Math.max(0,Math.min(a.end,b.end)-Math.max(a.start,b.start));
        const count = totals[rows[0].status], i = required.length ? 0 : 3;
        count[i]++;
        count[i+1] += Number(mandatory);
        count[i+2] += Number(mandatory || regions.length>0);
        for (const utterance of required) {
            coverage.utterances++;
            coverage.referenceMs += dt(utterance);
            coverage.signalMissMs += dt(utterance)-regions.reduce((n,h)=>n+overlap(h,utterance),0);
            if (dt(utterance)<=200) coverage.short++;
            if (!mandatory) {
                coverage.omitted++;
                coverage.uncoveredMs += dt(utterance);
                if (dt(utterance)<=200) coverage.shortOmitted++;
            }
        }
        // Only a proper subset of a mandatory row would narrow the search.
        if (!mandatory || !regions.length || ms(regions)===durationMs) continue;
        focus[required.length?'positive':'negative']++;
        focus.span += durationMs;
        focus.reference += ms(required);
        focus.hint += ms(regions);
        for (const hint of regions) {
            focus.regions++;
            const hit = required.reduce((n,r)=>n+overlap(r,hint),0);
            focus.hit += hit;
            if (!hit) focus.empty++;
            // Boundary error only on unambiguous one-to-one intersections.
            const refs = required.filter(r=>overlap(hint,r)>0);
            if (refs.length===1 && regions.filter(h=>overlap(h,refs[0])>0).length===1) {
                offsets.push([hint.start-refs[0].start,hint.end-refs[0].end]);
            }
        }
    }
    return {totals,focus,coverage,offsets};
}

test('speech alone would send every German control to review, music already requires review',()=>{
    assert.deepEqual(measureScenes(embedded),{
        // Positive total, mandatory, mandatory or signal. Then negative in the same order.
        totals:{german:[8,2,8,8,2,8],music:[7,7,7,9,9,9]},
        focus:{positive:7,negative:7,regions:24,empty:16,span:49260,hint:25220,reference:4235,hit:4235},
        coverage:{utterances:16,omitted:6,uncoveredMs:2465,referenceMs:7300,short:6,shortOmitted:3,signalMissMs:1490},
        offsets:[[-5,60],[-10,260],[-120,0],[-360,0],[-190,370],[-290,40],[-110,235],[-60,155]],
    });
});

test('same observations can represent opposite hearing decisions, even at matched timing',()=>{
    for (const [left,right] of [['e07','e14'],['e22','e23']]) {
        const a = embedded.find(e=>e.id===left), b = embedded.find(e=>e.id===right);
        assert.deepEqual([a.rows,a.frames,a.durationMs],[b.rows,b.frames,b.durationMs]);
        assert.notEqual(!!a.required.length,!!b.required.length);
    }
    const f = {start:720,end:1200,speech:0.95,music:0.95};
    for (const row of [{start:720,end:721},{start:1199,end:1200}]) {
        assert.deepEqual(activityRegions(row,[f]),[row]);
    }
    assert.equal(activityRegions({start:0,end:1200},[f]),null);
    assert.deepEqual(activityRegions(f,[{...f,speech:0.41}]),[]);
});

test('edge evidence lost before studio import cannot be inferred by a text filter',()=>{
    const core = {id:1,start:0,end:2400,language:'de',original:'Jetzt los.',run:'core',edge:false};
    const edge = {...core,edge:true,mixedAudio:true,run:'adjacent'};
    const make = row=>assembleReview(row,{status:'german',sourceLanguage:'de',de:''});
    assert.equal(make(edge).status,'unclear');
    assert.deepEqual(reconcile([core,edge]),reconcile([core]));
    const merged = make(reconcile([core,edge])[0]);
    assert.equal(prepareRows([merged],2400)[0].requiresDecision,false);
});

function filterScores(cases) {
    // All observations have identical metadata. No label, ID or scenario
    // enters the analysis, including for indistinguishable controls.
    const scores = cases.map(({original})=>{
        const row = {id:1,language:'de',sourceLanguage:'de',status:'german',start:0,end:2400,original,de:''};
        const before = dialogDraft([row],[],2400), after = turnsDraft([row],[],2400);
        assert.deepEqual(before.rows,after.rows);
        assert.equal(before.srt,after.srt);
        const rows = prepareRows(after.rows,2400);
        const snapshot = structuredClone(rows);
        const ids = switchCandidates(rows);
        assert.deepEqual(rows,snapshot);
        return [true,rows[0].requiresDecision,frenchTurn(row),ids.length>0];
    });
    const counts = {required:[0,0,0,0],none:[0,0,0,0],unknown:[0,0,0,0]};
    for (const [i,{expect}] of cases.entries()) {
        scores[i].forEach((value,k)=>counts[expect][k]+=Number(value));
    }
    return counts;
}

test('voluntary filter highlights a subset of automatic omissions without adding mandatory alerts',()=>{
    assert.deepEqual(filterScores(switches),{required:[25,0,11,6],none:[23,0,0,0],unknown:[8,0,1,0]});
    assert.deepEqual(filterScores(transfer),{required:[20,0,6,4],none:[20,0,0,0],unknown:[8,0,1,0]});
    // Even a new sentence can recycle a known response. Drop the whole
    // observation if it shares a nonempty fragment with the earlier set.
    const chunks = row => row.original.normalize('NFKC').toLowerCase().replaceAll('’',"'")
        .split(/[.!?,;–—\n]+|\s+-\s+/u).map(s=>s.trim().replace(/\s+/gu,' ')).filter(Boolean);
    const known = new Set(switches.flatMap(chunks));
    const unseen = transfer.filter(x=>chunks(x).every(s=>!known.has(s)));
    assert.deepEqual(filterScores(unseen),{required:[11,0,2,2],none:[15,0,0,0],unknown:[2,0,0,0]});
});

test('German imperatives, lyrics and mentions challenge the word list and the narrower phrase check',()=>{
    const row = {original:'Bitte, tu es nicht!',status:'german'};
    assert.equal(frenchTurn(row),true);
    for (const text of [row.original,'Non!','♪ Je suis ici ♪','„Ça va“ steht hier.','Der Titel: Ça va.']) {
        assert.equal(phraseTurn(text),false);
    }
    // A title without quotation marks can still look like dialogue.
    assert.equal(phraseTurn('So heißt das Lied. Ça va.'),true);
    const auto = {id:1,original:'Ça va?',requiresDecision:false,reviewed:true,include:false,flagged:false};
    assert.deepEqual(switchCandidates([auto,...[{include:true},{requiresDecision:true},{reviewed:false},
        {flagged:true},{requiresDecision:undefined}].map((patch,i)=>({...auto,id:i+2,...patch}))]),[1]);
});
