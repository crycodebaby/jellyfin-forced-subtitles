import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('studio distinguishes delayed updates, pause, recovery and completion', {
    skip: process.platform !== 'win32',
}, () => {
    const result = spawnSync('pwsh', ['-NoProfile', '-Command', `
        $ErrorActionPreference = 'Stop'
        . ./whisper-library.ps1
        $live = @{running=$true}
        Resolve-StudioState $live $false $false $true 2 1 0 299
        Resolve-StudioState $live $false $false $false 2 1 0 300
        Resolve-StudioState $live $false $true $false 2 1 0 301
        $live.stopRequested=$true
        Resolve-StudioState $live $false $false $false 2 1 0 1
        Resolve-StudioState @{stopped=$true} $false $false $true 2 1 0 1
        Resolve-StudioState @{} $false $false $true 2 1 0 1
        Resolve-StudioState @{} $false $false $false 2 1 0 1
        Resolve-StudioState @{} $false $false $false 2 2 1 1
        Resolve-StudioState @{} $false $false $false 2 2 0 1
        Resolve-StudioState @{} $false $false $false 0 0 0 1
        Resolve-StudioState @{} $true $false $false 2 0 0 1
        Resolve-StudioState @{running=$true;phase='Suche'} $false $false $false 0 0 0 1
        Resolve-StudioState @{running=$true;phase='Vorbereitung'} $false $false $false 0 0 0 1
    `], { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split(/\s+/), [
        'active', 'stale', 'interrupted', 'stopping', 'paused', 'failed', 'interrupted',
        'review', 'done', 'empty', 'preview', 'scan', 'preflight',
    ]);
});

test('monitor filters films, binds individual approvals to edits and recovers after a crash', {
    skip: process.platform !== 'win32',
}, t => {
    const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-ui-'));
    t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
    const media = join(root, 'Filme');
    const folder = join(root, 'runs', 'queue', '0000000000000001');
    const path = join(media, 'Licht und Schatten.mkv');
    for (const dir of [media, folder]) mkdirSync(dir, { recursive: true });
    for (const name of ['whisper-library.ps1', 'subtitle-queue.mjs']) {
        copyFileSync(new URL('../' + name, import.meta.url), join(root, name));
    }
    const write = (file, value) => writeFileSync(file, JSON.stringify(value));
    writeFileSync(path, 'video');
    write(join(folder, 'film.json'), { source: { path } });
    write(join(folder, 'review.json'), [
        { id: 21, start: 290000, status: 'foreign', original: 'Open the door!', de: 'Mach die Tür auf!', reason: 'Kurze Lesezeit' },
        { start: 330000, status: 'unclear', original: 'Hold on!', de: '' },
        { start: 86690000, status: 'foreign', original: 'The door is open!', de: 'Die Tür ist offen!' },
        { start: 290000, status: 'music', original: '♫', de: '' },
        { start: 10000, status: 'german', original: 'Ja.', de: '' },
        { start: 20000, status: 'overlap', original: 'Wait!', de: 'Warte!' },
    ]);
    const text = '1\r\n00:04:50,000 --> 00:04:52,000\r\nMach die Tür auf!\r\n\r\n2\r\n24:04:50,000 --> 24:04:52,000\r\nDie Tür ist offen!';
    writeFileSync(join(folder, 'Entwurf.de.forced.srt'), text);
    write(join(root, 'fixture.json'), {
        root: media, running: false, items: [
            { path: join(media, 'Film.mkv'), phase: 'Vorhandene deutsche Spur', percent: 100 },
            { path, phase: 'Zur Prüfung', folder, drafts: 2, lines: 6, unclear: 2, percent: 100 },
            { path: join(media, 'Defekt.mkv'), phase: 'Prüfung nötig', error: 'Tonspur fehlt', percent: 0 },
        ],
    });
    writeFileSync(join(root, 'check.ps1'), `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
. ./whisper-library.ps1
Show-WhisperLibrary $null -Verify -VerifyStatus (Resolve-Path fixture.json).Path -VerifyActions {
    if ($save.Enabled -or $state.dirty) { throw 'Loading a draft must not mark it as changed.' }
    if ($state.percent -ne 66 -or $totalText.Text -ne '2 von 3 erledigt' -or $status.Text -notmatch 'Fehler') {
        throw 'A partial failure must not look complete.'
    }
    if ($reviewGrid.RowCount -ne 5 -or $reviewHint.Text -notmatch 'Musik / Gesang 1') { throw 'Music hidden in review.' }
    if ($publish.Enabled -or $state.pending -ne 4 -or $pendingLabel.Text -ne '4 offen') { throw 'Editorial gate missing.' }
    try { Write-EditorialApproval; throw 'Unchecked rows must never publish.' }
    catch { if ($_.Exception.Message -notmatch 'offenen Stellen') { throw } }
    $filter.SelectedIndex = 5
    foreach ($left in 3,2,1,0) {
        $reviewGrid.CurrentCell = $reviewGrid.Rows[0].Cells[0]
        Confirm-ReviewRow
        if ($reviewGrid.RowCount -ne $left -or $state.pending -ne $left) { throw "Pending filter failed. $left, $($reviewGrid.RowCount) / $($state.pending) $($checkRow.Enabled)" }
    }
    if (!$publish.Enabled) { throw 'Confirmed rows should enable the final dialog.' }
    $filter.SelectedIndex = 4
    if ($reviewGrid.RowCount -ne 1 -or $reviewGrid.Rows[0].Tag.reason -ne 'Kurze Lesezeit') { throw 'Reading warning filter failed.' }
    $filter.SelectedIndex = 3
    if ($reviewGrid.RowCount -ne 1 -or $reviewGrid.Rows[0].Cells[1].Value -notmatch 'Musik / Gesang.*Kein automatischer Untertitel') {
        throw 'Wrong music filter.'
    }
    Open-ReviewCue $reviewGrid.Rows[0].Tag
    if ($state.tab -ne 0 -or $state.dirty) { throw 'Music must not navigate to a matching dialogue.' }
    $filter.SelectedIndex = 1
    if ($reviewGrid.RowCount -ne 2 -or $reviewGrid.Rows[0].Tag.status -ne 'unclear') { throw 'Wrong cue filter.' }
    $filter.SelectedIndex = 0
    Open-ReviewCue $reviewGrid.Rows[2].Tag
    if ($state.tab -ne 1 -or $draft.SelectedText -cne 'Die Tür ist offen!') { throw 'Wrong editor selection.' }
    $draft.SelectedText = 'Die Tür steht offen!'
    if (!$state.dirty -or !$save.Enabled) { throw 'Missing edit indication.' }
    if ($publish.Enabled) { throw 'Changed text accepted with stale approvals.' }
    Show-LibraryTab 0
    $filter.SelectedIndex = 5
    if ($reviewGrid.RowCount -ne 1 -or $reviewGrid.Rows[0].Cells[3].Value -notmatch 'steht offen') {
        throw 'Changed text missing or unrelated decisions reset.'
    }
    $reviewGrid.CurrentCell = $reviewGrid.Rows[0].Cells[0]
    Confirm-ReviewRow
    if (!$publish.Enabled) { throw 'Corrected text not accepted.' }
    $draft.Text = $draft.Text.Replace('24:04:52,000', '24:04:52,001')
    Show-LibraryTab 0
    if ($state.pending -ne 1 -or $publish.Enabled) { throw 'Timing change not detected.' }
    $crlf = [Environment]::NewLine
    $extra = $crlf + $crlf + '3' + $crlf + '25:00:00,000 --> 25:00:01,000' + $crlf + 'Nein!'
    $draft.Text = $draft.Text.Replace('24:04:52,001', '24:04:52,000') + $extra
    Show-LibraryTab 0
    if ($state.pending -ne 2 -or $reviewGrid.Rows[1].Tag.status -ne 'manual') { throw 'New SRT block not detected.' }
    $draft.Text = $draft.Text.Substring(0, $draft.Text.Length - $extra.Length)
    Show-LibraryTab 0
    $reviewGrid.CurrentCell = $reviewGrid.Rows[0].Cells[0]
    Confirm-ReviewRow
    $folder = $state.result.folder
    foreach ($name in 'review.json','film.json') {
        $file = Join-Path $folder $name
        $old = [IO.File]::ReadAllText($file)
        [IO.File]::WriteAllText($file, $old + ' ')
        try { Write-EditorialApproval; throw 'Changed input must not be approved.' }
        catch { if ($_.Exception.Message -notmatch 'extern geändert') { throw } }
        [IO.File]::WriteAllText($file, $old)
    }
    $filter.SelectedIndex = 0
    $search.Text = 'DEFEKT'
    Refresh-QueueFilter
    if ($queue.RowCount -ne 1 -or $state.dirty -or $publish.Enabled) { throw 'Filter or autosave failed.' }
    $search.Text = '[abc]'
    Refresh-QueueFilter
    if ($queue.RowCount -or $publish.Enabled) { throw 'Search must be literal.' }
    $search.Clear()
    $queueFilter.SelectedIndex = 1
    if ($queue.RowCount -ne 1 -or !$draft.Text.Contains('steht offen')) { throw 'Edit not restored.' }
    $edited = Join-Path $state.result.folder 'Bearbeitet.de.forced.srt'
    $prior = [IO.File]::ReadAllText($edited)
    [IO.File]::WriteAllText($edited, 'Parallel bearbeitet.')
    $draft.Text = 'Noch nicht gespeichert.'
    try { Save-CurrentDraft; throw 'Concurrent edits must be protected.' }
    catch { if ($_.Exception.Message -notmatch 'extern geändert') { throw } }
    try { Write-ReviewText 'Freigabe.de.forced.srt'; throw 'Stale edits must not be approved.' }
    catch { if ($_.Exception.Message -notmatch 'extern geändert') { throw } }
    Reload-CurrentDraft
    if ($draft.Text -cne 'Parallel bearbeitet.' -or $state.dirty) { throw 'External edit lost.' }
    [IO.File]::WriteAllText($edited, $prior)
    Reload-CurrentDraft
    if ($publish.Enabled -or $state.pending -ne 4) { throw 'Reload retained stale decisions.' }
    if ([IO.File]::Exists((Join-Path $folder 'Freigabe.de.forced.srt'))) { throw 'Unexpected early approval.' }
    $filter.SelectedIndex = 5
    foreach ($n in 1..4) {
        $reviewGrid.CurrentCell = $reviewGrid.Rows[0].Cells[0]
        Confirm-ReviewRow
    }
    Write-EditorialApproval
    $proof = Read-LibraryJson (Join-Path $folder 'Redaktion.json')
    if (($proof.reviewedIds -join ',') -ne '21,2,3,6' -or $proof.version -ne 1 -or
        $proof.filmSha256 -ne (Get-ReviewHash $folder 'film.json') -or
        $proof.reviewSha256 -ne (Get-ReviewHash $folder 'review.json') -or
        $proof.editedSha256 -ne (Get-ReviewHash $folder 'Bearbeitet.de.forced.srt') -or
        $proof.approvedSha256 -ne (Get-ReviewHash $folder 'Freigabe.de.forced.srt')) { throw 'Incorrect proof.' }
    $filter.SelectedIndex = 0
    $state.preview = Read-LibraryJson $state.status
    $state.preview.issueCount = 125
    $state.preview.issues = @(@{path='Test';error='Nicht lesbar'})
    Show-QueueSnapshot -Force
    if (!$draft.ReadOnly -or $publish.Enabled -or $save.Enabled) { throw 'Preview must be read only.' }
    if ($counts.Text -notmatch '126 Fehler' -or $detail.Text -notmatch '125 Scanfehler') { throw 'Missing scan failures.' }
    $state.preview.items += @(1..1000 | ForEach-Object {
        @{ path = Join-Path $env:JFS_MOVIES "Titel$_.mkv"; phase = 'Wartet'; percent = 0 }
    })
    $queueFilter.SelectedIndex = 0
    if ($queue.RowCount -ne 1003 -or $queue.CurrentRow.Tag.phase -ne 'Zur Prüfung') { throw 'Large list lost selection.' }
    $search.Text = 'Titel1000'
    Refresh-QueueFilter
    if ($queue.RowCount -ne 1 -or $queue.CurrentRow.Cells[0].Value -ne 'Titel1000') { throw 'Large list search failed.' }
    $search.Clear()
    $state.preview = $null
    $queueFilter.SelectedIndex = 0
    $snapshot = Read-LibraryJson $state.status
    $state.auto = $false
    Show-QueueSnapshot -Force
    if ($state.percent -ne 66 -or $status.Text -notmatch 'Fehler' -or !$state.resume -or $start.Text -ne 'Fortsetzen') {
        throw 'Manual partial failure must take priority over finished drafts.'
    }
    $onlyFailure = @{running=$false; items=@(@{path=$snapshot.items[2].path;phase='Prüfung nötig';percent=100;error='Tonspur fehlt'})}
    $onlyFailure | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $state.status
    Show-QueueSnapshot -Force
    if ($state.percent -ne 0 -or $totalText.Text -ne '0 von 1 erledigt' -or $counts.Text -notmatch '1 Fehler' -or $status.Text -notmatch 'Fehler') {
        throw 'Manual single failure counted as completed.'
    }
    $state.auto = $true
    $snapshot.error = 'Status passt nicht zur aktiven Warteschlange.'
    $snapshot.items[2].phase = 'Unterbrochen'
    $snapshot.items[2].error = ''
    $snapshot | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $state.status
    Show-QueueSnapshot -Force
    if ($autoStart.Text -ne 'Fortsetzen' -or $status.Text -notmatch '1 offen' -or $detail.Text -notmatch 'Fortsetzen') {
        throw 'A previous incompatible worker status needs a clear recovery action.'
    }
    $snapshot.error = ''
    $snapshot.running = $true
    $snapshot.ownerPid = $PID
    $snapshot.runId = [guid]::NewGuid().ToString()
    $snapshot.items[2].phase = 'Whisper analysiert'
    $snapshot.items[2].error = ''
    $snapshot.items[2].percent = 99
    $snapshot | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $state.status
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($autoLock))
    [IO.File]::WriteAllText($autoLock, "$PID")
    Show-QueueSnapshot -Force
    if (!$stop.Enabled -or $state.percent -eq 100) { throw 'Active run is not stoppable or rounds to 100.' }
    foreach ($phaseName in 'Spracherkennung gegenprüfen','Bedeutung prüfen') {
        $snapshot.items[2].phase = $phaseName
        $snapshot | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $state.status
        Show-QueueSnapshot -Force
        if (!$detail.Text.StartsWith($phaseLabels[$phaseName]) -or $state.visual -ne 'active' -or !$stop.Enabled) { throw 'Missing active QA step.' }
    }
    [IO.File]::Delete($autoLock)
    Show-QueueSnapshot
    if ($stop.Enabled -or $autoStart.Text -ne 'Fortsetzen' -or $queue.Rows[2].Tag.phase -ne 'Unterbrochen') {
        throw 'Stale snapshot must expose resume after worker loss.'
    }
    $snapshot.running = $false
    $snapshot.error = 'Status passt nicht zur aktiven Warteschlange.'
    $snapshot.items = @(
        @{path='Test-A.mkv';phase='Prüfung nötig';percent=36;error='Leere Whisper-Zeitspanne bei 00:41:20,000.'}
        @{path='Test-B.mkv';phase='Unterbrochen';percent=1}
        @{path='Test-C.mkv';phase='Vorhandene deutsche Spur';percent=100}
    ) + @(1..627 | ForEach-Object { @{path="Wartet$_.mkv";phase='Wartet';percent=0} })
    $snapshot | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $state.status
    Show-QueueSnapshot -Force
    if ($queue.RowCount -ne 630 -or $totalText.Text -ne '1 von 630 erledigt' -or $counts.Text -notmatch '1 Fehler' -or
        $status.Text -notmatch '628 offen' -or $autoStart.Text -ne 'Fortsetzen') { throw 'Incorrect 630-film recovery state.' }
    Toggle-FilmProblems
    if ($queue.RowCount -ne 1 -or $queue.Rows[0].Cells[5].Value -notmatch '00:41:20') { throw 'Missing time on failed film.' }
    Toggle-FilmProblems
    if ($queue.RowCount -ne 630) { throw 'Unable to return to full list.' }
    $state.status = Join-Path $monitorFolder 'selection-C.json'
    try { Resume-Selection; throw 'Missing selection must never start drive analysis.' }
    catch { if ($_.Exception.Message -notmatch 'Filmauswahl') { throw } }
}
`);
    const run = spawnSync('pwsh', ['-NoProfile', '-STA', '-File', 'check.ps1'], {
        cwd: root, timeout: 30000, windowsHide: true, encoding: 'utf8',
        env: { ...process.env, JFS_MOVIES: media, JFS_PREVIEW_PNG: '' },
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.equal(readFileSync(join(folder, 'Bearbeitet.de.forced.srt'), 'utf8'), text.replace('ist offen', 'steht offen'));
    assert.equal(readFileSync(join(folder, 'Entwurf.de.forced.srt'), 'utf8'), text);
    assert.equal(readFileSync(join(folder, 'Freigabe.de.forced.srt'), 'utf8'), text.replace('ist offen', 'steht offen'));
    const receipt = JSON.parse(readFileSync(join(folder, 'Redaktion.json'), 'utf8'));
    assert.deepEqual(receipt.finalBlockHashes, text.replace('ist offen', 'steht offen').split('\r\n\r\n')
        .map(block => createHash('sha256').update(block).digest('hex')));
    assert.equal(existsSync(join(media, 'Licht und Schatten.de.forced.srt')), false);
});

test('a reopened monitor pauses its own live automatic run by run ID', {
    skip: process.platform !== 'win32',
}, async t => {
    const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-ui-resume-'));
    t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
    const media = join(root, 'Filme');
    const status = join(root, 'runs', 'auto', 'status.json');
    mkdirSync(media);
    for (const name of ['whisper-library.ps1', 'auto.mjs']) {
        copyFileSync(new URL('../' + name, import.meta.url), join(root, name));
    }
    writeFileSync(join(media, 'Licht.mkv'), 'movie');
    writeFileSync(join(root, 'doctor.mjs'), '');
    // Keep auto.mjs, its named pipe, file locks and monitor intact. No external tools or models.
    writeFileSync(join(root, 'subtitle-queue.mjs'), `
        import { existsSync, readFileSync, writeFileSync } from 'node:fs';
        import { setTimeout as wait } from 'node:timers/promises';
        export const isComplete = () => false;
        if (process.argv[2] === 'drives') console.log(JSON.stringify([process.env.JFS_MOVIES]));
        if (process.argv[2] === 'analyze') {
            const items = JSON.parse(readFileSync(process.argv[3]));
            const output = process.argv[4];
            for (let i = 0; i < 300 && !existsSync(output + '.stop'); i++) await wait(50);
            items[0].phase = 'Unterbrochen';
            writeFileSync(output, JSON.stringify({ items, stopped: true, running: false }));
        }
    `);
    writeFileSync(join(root, 'resume.ps1'), `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
. ./whisper-library.ps1
Show-WhisperLibrary $null -Verify -VerifyActions {
    Restore-AutomaticView
    if (!$state.liveOwner -or !$state.runId -or !$stop.Enabled -or $state.worker) { throw 'Worker not recovered.' }
    Request-LibraryStop
    if ($stop.Enabled -or $status.Text -ne 'Anhalten angefordert') { throw 'Stop not acknowledged.' }
    for ($i = 0; $i -lt 100 -and (Test-Path -LiteralPath $autoLock); $i++) { Start-Sleep -Milliseconds 50 }
    Show-QueueSnapshot
    if ($stop.Enabled -or $autoStart.Text -ne 'Fortsetzen' -or $status.Text -ne 'Angehalten') {
        throw "Expected paused state. Observed $($status.Text)"
    }
}
`);
    const options = { cwd: root, windowsHide: true,
        env: { ...process.env, JFS_MOVIES: media, JFS_PREVIEW_PNG: '', JFS_MIN_FREE_GB: '1' } };
    const job = spawn(process.execPath, ['auto.mjs', 'run', media], options);
    const closing = once(job, 'close');
    try {
        const batch = join(root, 'runs', 'auto', 'batch.json');
        for (let i = 0; i < 100 && !existsSync(batch) && job.exitCode === null; i++) await wait(50);
        assert.ok(existsSync(batch));
        const run = spawnSync('pwsh', ['-NoProfile', '-STA', '-File', 'resume.ps1'],
            { ...options, timeout: 20000, encoding: 'utf8' });
        assert.ifError(run.error);
        assert.equal(run.status, 0, run.stderr || run.stdout);
        assert.equal((await closing)[0], 0);
        assert.equal(JSON.parse(readFileSync(status)).stopped, true);
        assert.equal(existsSync(join(media, 'Licht.de.forced.srt')), false);
    } finally {
        if (job.exitCode === null) {
            spawnSync(process.execPath, ['auto.mjs', 'stop'], { ...options, timeout: 3000 });
            await closing;
        }
    }
});
