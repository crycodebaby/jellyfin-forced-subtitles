import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pairTiming, speechAssignment } from '../tools/studio-assignment.mjs';
import { compareRepeats, repeatReport } from './studio-repeat-report.mjs';
import { simulateRepeat, observation } from './studio-repeat-experiment.mjs';
import { examples as first } from './studio-repeat-reference.mjs';
import { examples as hard } from './studio-repeat-hard.mjs';
import { examples as late } from './studio-repeat-late.mjs';
import { examples as inside } from './studio-repeat-inside.mjs';

const item = (cases,id)=>cases.find(c=>c.id===id);
const simulate = (example,settings)=>simulateRepeat(observation(example),settings);
const cases = [...first,...hard,...late,...inside];

test('Resolving an ambiguous speaker does not recover an extra 200 ms of speech',()=>{
    const scene = item(inside,'i14');
    const before = compareRepeats([scene]).all;
    const {all,delta} = compareRepeats([scene],{method:'inside'});
    assert.deepEqual([before.ambiguous,before.unresolvedMs,before.missedMs],[2,200,200]);
    assert.deepEqual([all.ambiguous,all.assignedMs,all.missedMs],[0,200,200]);
    assert.equal(delta.gainedUniqueMs,200);
    assert.equal(delta.lessMissed,0);
    assert.equal(delta.moreMissed,0);
});

test('A failed follow-up cannot replace a working proposal, including failure of only one half',()=>{
    for (const [scene,method] of [[item(hard,'h01'),'split'],[item(inside,'i07'),'inside']]) {
        const original = simulate(scene);
        assert.equal(original.decisions[0].include,true);
        const attempt = simulate(scene,{method});
        assert.equal(attempt.hypotheticalIds.length,method==='split'?2:1);
        for (const control of ['newHold','newSilent',...(method==='split'?['firstHold','secondHold']:[])]) {
            const retry = simulate(scene,{method,control});
            assert.deepEqual(retry.decisions,original.decisions);
            assert.equal(retry.fallback,true);
            assert.deepEqual(retry.hypotheticalIds,[]);
            assert.deepEqual(retry.offsets,original.offsets);
        }
    }
});

test('A shared reading covering only 20 ms can be a missed short reply or a false alarm in German',()=>{
    const [a,b,c] = ['l01','l02','l03'].map(id=>item(late,id));
    assert.deepEqual(observation(a),observation(b));
    assert.deepEqual(observation(a),observation(c));
    const method='late';
    for (const scene of [a,b]) {
        const {all,delta} = compareRepeats([scene],{method});
        assert.deepEqual([delta.gained,all.assignedMs,all.aligned,all.ok],[1,20,0,1]);
        assert.equal(all.undercoverage,1);
        assert.equal(all.overhang,1);
    }
    const {all} = compareRepeats([c],{method});
    assert.equal(all.extra,1);
    assert.equal(all.unknownDrafts,0);
    assert.deepEqual([all.flaggedOpen,all.outsideFilter,all.outsideExtra],[1,1,1]);
});

test('Switching the assigned voice must expose both the lost and newly matched reference',()=>{
    const scene = {...first[0],original:'Attends !',de:'Warte!',kind:'two',
        required:[[18600,19000],[20500,20800]],readings:[[18000,18550],[20500,20800]]};
    const {all,delta} = compareRepeats([scene],{method:'exclusive'});
    assert.equal(all.unique,1);
    assert.deepEqual([delta.gained,delta.lost,delta.gainedUniqueMs,delta.lostUniqueMs],[1,1,300,400]);
    assert.deepEqual([delta.lessMissed,delta.moreMissed],[0,100]);
});

test('An ambiguous voice cannot hide a separate unflagged extra proposal in the same scene',()=>{
    const scene = {...item(hard,'h01'),required:[[18660,18860],[19000,19200]]};
    const {all} = compareRepeats([scene],{method:'split'});
    assert.deepEqual([all.ambiguous,all.ambiguousProposals,all.extra,all.outsideFilter],[2,1,1,2]);
    assert.deepEqual([all.outsideUnresolved,all.outsideExtra],[1,1]);
});

test('Speech coverage and endpoint limits are inclusive, directional and independent of reading time',()=>{
    const ref = {start:1000,end:2000};
    const check = (start,end)=>pairTiming(ref,{start,end},5000);
    assert.equal(check(750,2000).aligned,true);
    assert.equal(check(751,2002).coversProposal,false);
    assert.equal(check(1200,2000).aligned,true);
    assert.equal(check(1201,2000).coversReference,false);
    assert.equal(check(749,2000).boundaries,false);
    assert.equal(check(2000,3000).aligned,false);
    assert.equal(pairTiming({start:1000,end:1200},ref,5000).aligned,false);
    assert.equal(speechAssignment([ref],[ref],5000).summary.full,1);
    assert.throws(()=>speechAssignment([ref],[ref],1999));
    assert.throws(()=>speechAssignment([ref],Array(257).fill(ref),5000));
    assert.throws(()=>speechAssignment([ref],[{start:1,end:1}],5000));
    assert.throws(()=>pairTiming(ref,ref,Infinity));
});

test('The same positive probe can support a real second voice or an echo, never use a cluster twice',()=>{
    const reply = item(hard,'h01'), echo = item(hard,'h02');
    assert.deepEqual(observation(reply),observation(echo));
    const split = simulate(reply,{method:'split'});
    assert.deepEqual(split,simulate(echo,{method:'split'}));
    assert.deepEqual(split.offsets,[17450]);
    assert.deepEqual(split.hypotheticalIds,[1,2]);
    assert.ok(split.decisions.every(r=>r.include && r.requiresDecision && !r.reviewed));
    const real = compareRepeats([reply],{method:'split'}).all;
    const duplicate = compareRepeats([echo],{method:'split'}).all;
    assert.deepEqual([real.aligned,real.extra,duplicate.aligned,duplicate.extra],[2,0,1,1]);
    assert.equal(simulate(reply,{method:'split',control:'cluster'}).split,false);
    const single = {...reply,readings:[[19800,20200]]};
    const twoProbes = simulate(single,{shift:10});
    assert.deepEqual(twoProbes.offsets,[17450,18405]);
    assert.equal(twoProbes.decisions.filter(r=>r.include).length,1);
    assert.equal(simulate(single,{method:'split'}).split,false);
    assert.equal(simulate({...reply,readings:[[19000,20100],[19990,20450]]},{method:'split'}).split,false);
    assert.equal(simulate({...reply,readings:[[19000,19400],[20100,21451]]},{method:'split'}).split,false);
});

test('Labels stay outside the trial, an omitted or unknown answer never counts as a good translation',()=>{
    const wrong = item(hard,'h13');
    const raw = compareRepeats([wrong]).all;
    assert.deepEqual([raw.rawWrong,raw.wrong,raw.missing],[1,0,2]);
    const unknown = {...first[0],meaning:'unknown',kind:'unknown',required:[]};
    assert.deepEqual(simulate(unknown),simulate(first[0]));
    const open = compareRepeats([unknown]).all;
    assert.deepEqual([open.unknownDrafts,open.ok,open.wrong],[1,0,0]);
    for (const patch of [{id:''},{kind:'other'},{meaning:null},{readings:null},{readings:[[1,0]]},
        {required:[]},{required:[[1,1],[2,3]]}]) {
        assert.throws(()=>compareRepeats([{...first[0],...patch}]));
    }
    assert.throws(()=>compareRepeats([wrong,wrong]));
    assert.throws(()=>compareRepeats([wrong],{method:''}));
    assert.throws(()=>simulate(wrong,{shift:1}));
});

test('Frozen repeat report keeps recognition, proposed translations and time disjoint across controls',()=>{
    assert.equal(new Set(cases.map(r=>r.id)).size,96);
    const cli = spawnSync(process.execPath,['tests/studio-repeat-report.mjs'],{encoding:'utf8',timeout:30000});
    assert.equal(cli.status,2,cli.stderr);
    const report = JSON.parse(cli.stdout);
    assert.deepEqual(report,repeatReport());
    assert.equal(report.semanticApproval,false);
    assert.equal(report.translation,'simulated');
    assert.equal(report.origin,'synthetic');
    assert.ok(report.failures.some(([,method,key])=>method==='current' && key==='excessMs'));
    const expected = {
        current:  [96,96,46,52,2,19,7,11,0,0,23100,103970],
        separate: [192,192,50,48,2,20,7,12,0,0,21460,109330],
        split:    [114,96,51,47,2,30,9,12,8,5,21240,90080],
        exclusive:[98,96,46,52,2,21,7,11,0,0,23100,101180],
        late:     [101,96,50,48,2,20,7,12,2,1,21940,105000],
        inside:   [96,96,43,57,0,23,7,11,10,8,25470,58772],
    };
    for (const [method,{all:v}] of Object.entries(report.totals)) {
        assert.deepEqual([v.decisions,v.probes,v.unique,v.missing,v.ambiguous,v.extra,v.unknownDrafts,v.wrong,
            v.aligned,v.alignedOk,v.missedMs,v.excessMs],expected[method]);
        assert.deepEqual([v.cases,v.rawOk,v.rawWrong,v.rawOpen,v.required,v.short,v.targetMs],[96,47,17,32,100,99,44530]);
        assert.equal(v.unique,v.ok+v.wrong+v.meaningOpen);
        assert.equal(v.proposals,v.unique+v.ambiguousProposals+v.extra);
        assert.equal(v.decisions,v.held+v.proposals+v.unknownDrafts);
        assert.equal(v.decisions,v.flaggedOpen+v.outsideFilter);
    }
    const {current,split,inside:trim} = report.totals;
    assert.deepEqual(current.negative,{german:6,music:5,noise:5,silent:1});
    assert.deepEqual([current.all.warnedWrong,current.all.outsideWrong,current.all.outsideExtra],[4,7,18]);
    assert.deepEqual([split.delta.gainedUniqueMs,split.delta.lostUniqueMs,split.delta.moreExtra],[2730,870,11]);
    assert.deepEqual([trim.delta.gained,trim.delta.lost,trim.delta.moreMissed],[3,6,2370]);
    for (const group of Object.values(report.results)) {
        for (const {changes,all} of Object.values(group)) {
            for (const control of ['empty','noVoice','music','mute','auditHold']) {
                assert.equal(changes[control].proposals+changes[control].unknownDrafts,0);
                assert.equal(changes[control].missedMs,all.targetMs);
            }
            assert.equal(changes[10].merged,0);
            assert.equal(changes[10].decisions,2*all.cases);
            assert.equal(changes[10].missedMs,group.separate.all.missedMs);
            assert.equal(changes.mute.probes,0);
            for (const control of ['newHold','newSilent']) {
                assert.equal(changes[control].hypotheticalDrafts,0);
            }
        }
        assert.equal(group.current.changes[-10].merged,group.current.all.cases);
        assert.equal(group.current.changes[-10].assignedMs,group.current.all.assignedMs);
    }
    const transfer = report.results.inside.inside;
    assert.deepEqual([transfer.all.aligned,transfer.all.extra,transfer.all.missedMs],[6,6,5210]);
    const delayed = transfer.changes.delayed;
    assert.deepEqual([delayed.aligned,delayed.extra,delayed.missedMs],[0,11,6690]);
});

test('WPF distinguishes flagged and open readings on either side of the merge boundary',{
    skip:process.platform!=='win32',
},t=>{
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()),'studio-repeat-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}));
    copyFileSync(new URL('../Whisper-Studio.ps1',import.meta.url),join(dir,'Whisper-Studio.ps1'));
    const jobs = [0,10].map(shift=>{
        const rows = cases.flatMap((scene,i)=>simulate(scene,{shift}).decisions.map(row=>{
            const result = {...row,id:2*i+row.id};
            for(const k of ['start','end','speechStart','speechEnd']) result[k]+=i*42000;
            return result;
        }));
        return {id:'batch'+shift,version:1,stream:0,label:'Ton 0',title:'Test',
            phase:'review',simulated:true,done:0,total:rows.length,rows};
    });
    writeFileSync(join(dir,'batches.json'),JSON.stringify(jobs));
    writeFileSync(join(dir,'check.ps1'),String.raw`
$ErrorActionPreference = 'Stop'
. ./Whisper-Studio.ps1
Show-WhisperStudio -Verify {
    $batches = Get-Content -Raw -LiteralPath 'batches.json' | ConvertFrom-Json -AsHashtable
    foreach ($batch in $batches) {
        Set-StudioSnapshot @{ok=$true;jobs=@($batch);selected=$batch.id} 'import'
        $count = if ($batch.id -eq 'batch0') { 28 } else { 119 }
        if ($state.filter -ne 0 -or $state.items.Count -ne $count) { throw 'Flagged cases' }
        $views.Filter.SelectedIndex = 1
        if ($state.items.Count -ne $batch.total -or $state.dirty -or $state.requests.Count) { throw 'Open cases' }
        $hasContext = $views.Overlap.Visibility -eq 'Visible'
        if ($hasContext -ne ($batch.id -eq 'batch10')) { throw 'Invented or missing neighbour' }
        if ($views.Bar.Value -ne 0 -or $window.IsVisible) { throw 'Changed review progress' }
    }
}
`);
    const run = spawnSync('pwsh',['-NoProfile','-STA','-File','check.ps1'],{
        cwd:dir,windowsHide:true,encoding:'utf8',timeout:30000,
    });
    assert.equal(run.status,0,run.stderr || run.error?.message);
});
