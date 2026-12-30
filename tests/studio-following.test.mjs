import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { turnsDraft } from '../tools/studio-turns.mjs';
import { simulatePair } from './studio-following-experiment.mjs';
import { compareFollowing, followingReport } from './studio-following-report.mjs';
import { examples as first } from './studio-following-reference.mjs';
import { examples as transfer } from './studio-following-transfer.mjs';
import { examples as punctuation } from './studio-following-punctuation.mjs';

const cohorts={first,transfer,punctuation};
const cases=Object.values(cohorts).flat();

test('The worker can promote a later reading before import, Studio keeps a stored overlap',()=>{
    const [reply,duplicate]=first;
    assert.deepEqual(reply.rows,duplicate.rows);
    assert.deepEqual([reply.expect,duplicate.expect],['needed','duplicate']);
    const rows=structuredClone(reply.rows);
    const before=simulatePair(rows);
    assert.deepEqual(before.review.map(r=>r.status),['foreign','overlap']);
    assert.equal(before.workerSrt.length,1);
    assert.match(before.workerSrt[0],/18,900 --> 00:00:20,400/);
    const replay=turnsDraft(before.review,[],42000);
    assert.deepEqual(replay.rows.map(r=>r.status),['unclear','overlap']);
    assert.equal(replay.srt,'');
    for (const hold of ['audit','confidence','reread']) {
        const {review,workerSrt,decisions}=simulatePair(rows,hold);
        assert.deepEqual(review.map(r=>r.status),['unclear','foreign']);
        assert.deepEqual(review.map(r=>r.speechConfirmed),[hold==='reread'?false:undefined,true]);
        assert.equal(review[0].audit,{audit:'uncertain',confidence:undefined,reread:'ok'}[hold]);
        assert.equal(workerSrt.length,1);
        assert.match(workerSrt[0],/19,800 --> 00:00:21,100/);
        assert.deepEqual(decisions.map(r=>r.include),[false,true]);
        assert.ok(decisions.every(r=>!r.reviewed && r.requiresDecision));
    }
    assert.deepEqual(rows,reply.rows);
});

test('A 10 ms difference can merge either a real second utterance or a duplicate',()=>{
    for (const item of first.slice(0,2)) {
        const rows=structuredClone(item.rows);
        rows[1].start=19700;
        assert.deepEqual(simulatePair(rows,'audit'),{merged:true});
        const {timing}=compareFollowing([{...item,rows}]);
        assert.equal(timing.absent,item.expect==='needed'?1:0);
        assert.equal(timing.missedMs,item.expect==='needed'?330:0);
        rows[1].start+=10;
        assert.equal(simulatePair(rows).review[1].status,'overlap');
        assert.equal(simulatePair(rows,'audit').review[1].status,'foreign');
    }
});

test('Frozen cohorts retain missed speech, context errors and uncertain cases across three independent holds',()=>{
    const report=followingReport();
    assert.equal(report.exitCode,2);
    assert.equal(report.origin,'synthetic');
    assert.equal(report.translation,'simulated');
    assert.deepEqual(report.failures,[
        'first.unwanted','first.missedTime','first.wrongTranslation',
        'transfer.unwanted','transfer.missedTime','transfer.wrongTranslation',
        'punctuation.unwanted','punctuation.wrongTranslation',
    ]);
    assert.equal(new Set(cases.map(item=>item.id)).size,86);
    for(const [key,items] of Object.entries(cohorts)) {
        const run=report.results[key];
        for(const hold of ['confidence','reread']) assert.deepEqual(compareFollowing(items,hold),run);
        for(const group of Object.values(run.selection)) {
            assert.equal(group.originallyIncluded,0);
            assert.equal(group.shown,group.moved);
            assert.equal(group.merged+group.moved,group.cases);
        }
        assert.deepEqual(['needed','duplicate','spurious','fragment','unknown'].map(k=>run.selection[k].shown),
            {first:[10,3,4,4,3],transfer:[13,4,5,4,1],punctuation:[12,0,0,12,4]}[key]);
        assert.deepEqual([run.hiddenInFilter,run.neededText.ok,run.neededText.wrong,run.neededText.warnedWrong,
            run.neededText.warnedOk,run.neededText.unknown],
            {first:[21,7,3,2,0,0],transfer:[23,11,2,1,0,0],punctuation:[27,9,3,1,0,0]}[key]);
        const {targetMs,missedMs,excessMs,displayExtraMs,full,partial,disjoint,absent}=run.timing;
        assert.deepEqual([targetMs,missedMs,excessMs,displayExtraMs,full,partial,disjoint,absent],
            {first:[6170,1220,9130,260,10,0,0,2],transfer:[6960,1930,6160,2400,10,1,2,1],
                punctuation:[15200,0,0,500,12,0,0,0]}[key]);
        const {needed,fragment,duplicate}=run.selection;
        assert.deepEqual([fragment.continuation,needed.continuation,duplicate.lexical,needed.lexical],
            {first:[4,0,3,2],transfer:[4,0,3,3],punctuation:[8,8,0,4]}[key]);
    }
    assert.deepEqual(followingReport(),report);
});

test('Scoring rejects missing, contradictory or invalid reference intervals',()=>{
    for(const patch of [{expect:'other'},{meaning:null},{required:[]},{required:[{start:1,end:1}]},{expect:'unknown'}]) {
        assert.throws(()=>compareFollowing([{...first[0],...patch}]));
    }
    assert.throws(()=>simulatePair(first[0].rows,'unknown'));
    const cli=spawnSync(process.execPath,['tests/studio-following-report.mjs'],{encoding:'utf8'});
    assert.equal(cli.status,2,cli.stderr);
    assert.deepEqual(JSON.parse(cli.stdout),followingReport());
});

test('WPF shows every surviving pair across filters without changing decisions or carrying stale context', {
    skip:process.platform!=='win32',
},t=>{
    const dir=mkdtempSync(join(realpathSync.native(tmpdir()),'studio-overlap-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:4}));
    copyFileSync(new URL('../Whisper-Studio.ps1',import.meta.url),join(dir,'Whisper-Studio.ps1'));
    const jobs=cases.map(({rows})=>simulatePair(rows,'audit')).filter(r=>!r.merged).map(({decisions},i)=>({
        id:'case'+i,phase:'review',version:3,title:'Test',label:'Ton 0',stream:0,
        simulated:true,done:0,total:2,rows:decisions,
    }));
    assert.equal(jobs.length,79);
    writeFileSync(join(dir,'cases.json'),JSON.stringify(jobs));
    writeFileSync(join(dir,'exercise.ps1'),String.raw`
$ErrorActionPreference = 'Stop'
. ./Whisper-Studio.ps1
Show-WhisperStudio -Verify {
    function Set-TestCase($Item, $Action = 'list') {
        Set-StudioSnapshot @{ok=$true; jobs=@($Item); selected=$Item.id} $Action
    }
    $cases = Get-Content -Raw -LiteralPath 'cases.json' | ConvertFrom-Json -AsHashtable
    $before = ConvertTo-Json -InputObject $cases -Depth 6
    $hidden = 0
    foreach ($case in $cases) {
        Set-TestCase $case 'import'
        if ($state.filter -ne 0 -or $state.row.id -ne 1) { throw 'Expected the held row first' }
        if ($state.items.Count -eq 1) { $hidden++ }
        if ($views.Overlap.Visibility -ne 'Visible' -or $views.Overlap.IsExpanded -or
            $views.Overlap.Header -ne 'Zeitüberschneidungen (1)' -or
            !$views.OverlapText.Text.Contains($case.rows[1].original) -or
            !$views.OverlapText.Text.Contains('Vorschlag   ' + $case.rows[1].de)) { throw 'Missing proposal' }
        $views.Overlap.IsExpanded = $true
        $views.Filter.SelectedIndex = 2
        Show-StudioRow 1
        if ($views.Overlap.IsExpanded -or !$views.OverlapText.Text.Contains($case.rows[0].original) -or
            !$views.OverlapText.Text.Contains('Zurückgestellt   ' + $case.rows[0].de)) { throw 'Missing alternative' }
        if ($state.dirty -or $state.requests.Count -or $window.IsVisible) { throw 'Unexpected action' }
    }
    if ($hidden -ne 71 -or $before -cne (ConvertTo-Json -InputObject $cases -Depth 6)) { throw 'Filter or data changed' }
    Set-TestCase $cases[0] 'import'
    $views.Overlap.IsExpanded = $true
    Set-TestCase $cases[0]
    if (!$views.Overlap.IsExpanded) { throw 'Lost context on refresh' }
    $next = $cases[0].Clone()
    $next.version = 4
    Set-TestCase $next
    if ($views.Overlap.IsExpanded) { throw 'Carried context across versions' }
    $views.Overlap.IsExpanded = $true
    Set-TestCase $cases[0]
    if (!$views.Overlap.IsExpanded -or $state.job.version -ne 4) { throw 'Late reply' }
    $other = $cases[1]
    $other.version = 4
    Set-TestCase $other
    if ($views.Overlap.IsExpanded) { throw 'Carried context across jobs' }
    $other.rows[0].end = 21000
    $other.rows[1].speechStart = $other.rows[0].speechEnd
    Show-StudioJob $other
    if ($views.Overlap.Visibility -ne 'Collapsed' -or $views.OverlapText.Text) { throw 'Display extension counted' }
    $other.rows[1].speechStart = 19800
    $other.rows[1].start = 21000
    $other.rows[1].reviewed = $true
    $other.rows += @(
        @{id=3;speechStart=18000;speechEnd=19999;reviewed=$true;include=$false;de='Test'},
        @{id=4;speechStart=-5;speechEnd=20000},
        @{id=5;speechStart='19000';speechEnd=20000},
        @{id=6;speechEnd=20000},
        @{id=7;speechStart=19000;speechEnd=19000}
    )
    Show-StudioJob $other
    if ($views.Overlap.Header -ne 'Zeitüberschneidungen (2)' -or $views.OverlapText.Text -notmatch 'Aufgenommen' -or
        $views.OverlapText.Text -notmatch 'Ausgelassen' -or $views.OverlapText.Text -notmatch 'Kein Wortlaut erkannt' -or
        $views.OverlapText.Text -notmatch '00:00:19,800 – 00:00:20,400') { throw 'Invalid original context' }
    $other.phase = 'stale'
    Show-StudioJob $other
    if ($views.OverlapText.Text -or $views.Overlap.Header) { throw 'Outdated context' }
    Set-StudioSnapshot @{ok=$true;jobs=@()} 'list'
    if ($views.Overlap.Visibility -ne 'Collapsed') { throw 'Missing job' }
}
`);
    const result=spawnSync('pwsh',['-NoProfile','-STA','-File','exercise.ps1'],{
        cwd:dir,windowsHide:true,encoding:'utf8',timeout:30000,
    });
    assert.equal(result.status,0,result.stderr || result.error?.message);
});
