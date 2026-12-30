import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Studio prüft Entscheidungen, Pausen und verspätete Antworten ohne sichtbares Fenster', {
    skip: process.platform !== 'win32',
}, t => {
    const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'studio-wpf-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    copyFileSync(new URL('../Whisper-Studio.ps1', import.meta.url), join(dir, 'Whisper-Studio.ps1'));
    mkdirSync(join(dir, 'tools'));
    // Only the local process contract is exercised. No live queue, real source or credentials.
    writeFileSync(join(dir, 'tools', 'studio-cli.mjs'), `
import { readFileSync, writeFileSync } from 'node:fs';
const request = JSON.parse(readFileSync(0, 'utf8'));
if (process.argv.length !== 2) throw Error('Keine Daten als Argumente');
writeFileSync('sent.json', JSON.stringify(request));
if (request.action === 'list') await new Promise(resolve => setTimeout(resolve, 120));
console.log(readFileSync('reply.json', 'utf8'));
`);
    writeFileSync(join(dir, 'test.ps1'), String.raw`
$ErrorActionPreference = 'Stop'
. ./Whisper-Studio.ps1
if ((Read-StudioTime '25:01:02.345') -ne 90062345 -or (Format-StudioTime 90062345) -ne '25:01:02,345') { throw 'Tageswechsel' }
Show-WhisperStudio -Verify {
    function Check-StudioUi([bool]$Pass,[string]$Case) { if (!$Pass) { throw $Case } }
    function Click-StudioButton($Button) {
        Check-StudioUi ($Button.IsEnabled -and $Button.Visibility -eq 'Visible') 'Aktion gesperrt'
        $Button.RaiseEvent([System.Windows.RoutedEventArgs]::new([System.Windows.Controls.Button]::ClickEvent))
    }
    function Set-Reply($Jobs) {
        @{ok=$true;jobs=$Jobs;selected='a'} | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath 'reply.json' -Encoding utf8NoBOM
    }
    function Drain-Requests {
        $limit = [datetime]::UtcNow.AddSeconds(6)
        while ($state.requests.Count -and [datetime]::UtcNow -lt $limit) {
            Receive-StudioRequests
            Start-Sleep -Milliseconds 10
        }
        Check-StudioUi (!$state.requests.Count) 'Rückmeldung fehlt'
        Get-Content -LiteralPath 'sent.json' -Raw | ConvertFrom-Json
    }
    Check-StudioUi (!$window.IsVisible -and $views.Primary.Visibility -eq 'Collapsed' -and !$state.jobs.Count) 'Leerer Start'
$views.Reduce.IsChecked = $true
$data = @(
    @{id='a';version=3;stream=0;label='Ton 0 · aaaaaaaa';title='Die Insel am Fjord und der vergessene Leuchtturm';phase='review';simulated=$true;provenance='simulated';detail='Höre die markierten Stellen gegen und prüfe die deutsche Fassung.';done=1;total=3;rows=@(
    @{id=16;start=55230;end=57100;flagged=$false;reviewed=$true;include=$true;original='Attends !';de='Warte!'}
    @{id=18;start=61550;end=63200;speechStart=61550;speechEnd=62750;flagged=$true;reviewed=$false;include=$true;reason='Sprache und Störgeräusche überlagern sich. Bitte gegenhören.';original='On y va maintenant ?';de='Gehen wir jetzt?'}
    @{id=26;start=123800;end=126000;flagged=$true;reviewed=$false;include=$false;reason='Sprachwechsel prüfen.';original='Oui !';de='Ja!'}
    )}
    @{id='b';version=5;stream=1;label='Ton 1 · bbbbbbbb';title='Die Insel am Fjord und der vergessene Leuchtturm';phase='paused';simulated=$true;provenance='simulated';detail='Du kannst die Prüfung fortsetzen.';done=0;total=0;rows=@()}
    @{id='c';version=1;stream=0;label='Ton 0 · cccccccc';title='An der Hafenmauer';phase='ready';simulated=$true;provenance='simulated';detail='';done=0;total=0;rows=@()}
)
Set-StudioSnapshot (@{ok=$true; jobs=$data;selected='a'} | ConvertTo-Json -Depth 10 | ConvertFrom-Json -AsHashtable) 'import'

    Check-StudioUi ($views.Jobs.Items.Count -eq 3 -and $state.row.id -eq 18 -and $views.Start.Text -eq '00:01:01,550') 'Auffällige zuerst'
    Check-StudioUi ($views.Jobs.Items[0].Name -eq $views.Jobs.Items[1].Name -and $views.Jobs.Items[0].Label -ne $views.Jobs.Items[1].Label -and $views.BindingLabel.Text -eq $data[0].label) 'Gleicher Titel, andere Tonspur'
    Check-StudioUi ($views.Bar.Value -eq 1 -and $views.Bar.Maximum -eq 3 -and $views.Primary.Content -eq 'Stelle bestätigen') 'Prüfstand'
    Check-StudioUi ($views.Speech.Text -match '00:01:02,750' -and $views.End.Text -eq '00:01:03,200') 'Sprechzeit getrennt von Anzeigezeit'
    $panel = $window.Content
    $panel.Background = $window.Background
    $size = [System.Windows.Size]::new(1150,764)
    $panel.Measure($size)
    $panel.Arrange([System.Windows.Rect]::new($size))
    $panel.UpdateLayout()
    $bitmap = [System.Windows.Media.Imaging.RenderTargetBitmap]::new(1150,764,96,96,[System.Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($panel)
    Check-StudioUi ($views.Translation.ActualWidth -gt 300 -and $views.Primary.ActualWidth -gt 100 -and !$views.Body.HasAnimatedProperties) 'Layout oder reduzierte Bewegung'
    Click-StudioButton $views.Next
    Check-StudioUi ($state.row.id -eq 26 -and $views.Primary.Content -eq 'Auslassung bestätigen') 'Auslassen'
    $views.Filter.SelectedIndex = 2
    Check-StudioUi ($state.row.id -eq 16 -and $views.Index.Text -eq '1 von 3') 'Alle Stellen'
    Click-StudioButton $views.Next
    Set-StudioSnapshot (@{ok=$true; jobs=$data;selected='b'} | ConvertTo-Json -Depth 10 | ConvertFrom-Json -AsHashtable) 'analyze'
    Check-StudioUi ($state.job.id -eq 'a' -and $state.row.id -eq 18 -and $views.Filter.SelectedIndex -eq 2) 'Fremder Analyseabschluss änderte Position'
    $views.Filter.SelectedIndex = 0
    Set-Reply $data
    Click-StudioButton $views.Refresh
    $views.Translation.Text = 'Können wir gehen?'
    $views.Jobs.SelectedIndex = 1
    Check-StudioUi ($state.dirty -and $views.Jobs.SelectedIndex -eq 0) 'Ungespeicherte Änderung'
    $null = Drain-Requests
    Check-StudioUi ($views.Translation.Text -eq 'Können wir gehen?') 'Verspäteter Status überschrieb Korrektur'
    $views.End.Text = '00:60:00,000'
    Click-StudioButton $views.Primary
    Check-StudioUi (!$state.requests.Count -and $views.Notice.Text -match 'Zeit') 'Zeitprüfung'
    $views.End.Text = '00:01:03,270'
    '{"ok":false,"validation":true,"error":"Text prüfen."}' | Set-Content -LiteralPath 'reply.json' -Encoding utf8NoBOM
    Click-StudioButton $views.Primary
    $null = Drain-Requests
    Check-StudioUi ($state.dirty -and $views.Editor.IsEnabled -and $views.Translation.Text -eq 'Können wir gehen?') 'Korrektur nach abgelehnter Zeile'
    $data[0].version = 4
    $data[0].done = 2
    $data[0].rows[1].reviewed = $true
    Set-Reply $data
    Click-StudioButton $views.Primary
    $sent = Drain-Requests
    Check-StudioUi ($sent.action -eq 'edit' -and $sent.version -eq 3 -and $sent.rowId -eq 18 -and $sent.end -eq 63270 -and $sent.de -eq 'Können wir gehen?') 'Geänderte Zeile'
    Check-StudioUi (!$state.dirty -and $state.row.id -eq 26 -and $views.Bar.Value -eq 2) 'Nächste offene Stelle'
    $data[0].version = 5
    $data[0].done = 3
    $data[0].rows[2].reviewed = $true
    $data[0].phase = 'checked'
    Set-Reply $data
    Click-StudioButton $views.Primary
    $sent = Drain-Requests
    Check-StudioUi ($sent.action -eq 'edit' -and !$sent.include -and $sent.rowId -eq 26 -and $sent.version -eq 4) 'Auslassungsentscheidung'
    Check-StudioUi (!$views.Primary.IsEnabled -and $views.Notice.Text -match 'gesperrt') 'Keine Freigabe für Simulation'
    Check-StudioUi ($views.Origin.Text -match 'simuliert') 'Simulationshinweis'
    Invoke-StudioAction 'approve'
    Check-StudioUi (!$state.requests.Count) 'Keine Selbstfreigabe'
    $views.Jobs.SelectedIndex = 1
    Check-StudioUi ($views.BindingLabel.Text -eq $data[1].label) 'Tonspur des gewählten Auftrags'
    Check-StudioUi ($views.Primary.Content -eq 'Fortsetzen' -and $views.Meter.Visibility -eq 'Collapsed') 'Wiederanlauf'
    $data[1].phase = 'analyzing'
    $data[1].version = 6
    Set-Reply $data
    Click-StudioButton $views.Primary
    $sent = Drain-Requests
    Check-StudioUi ($sent.action -eq 'analyze' -and $sent.id -eq 'b' -and $views.Primary.Content -eq 'Pausieren') 'Analyse'
    $data[1].phase = 'paused'
    $data[1].version = 7
    Set-Reply $data
    Click-StudioButton $views.Primary
    Check-StudioUi ($views.Phase.Text -eq 'Analyse läuft' -and !$views.Primary.IsEnabled) 'Pause erst nach Bestätigung'
    $sent = Drain-Requests
    Check-StudioUi ($sent.action -eq 'pause' -and $sent.version -eq 6 -and $views.Phase.Text -eq 'Pausiert') 'Pause bestätigt'
    $data[1].version = 5
    $data[1].phase = 'verified'
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='b'} 'list'
    Check-StudioUi ($views.Phase.Text -eq 'Pausiert') 'Veraltete Antwort'
    $data[1].version = 8
    $data[0].simulated = $false
    $data[0].provenance = 'unverified'
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'import'
    Check-StudioUi ($views.Origin.Text -match 'Modellherkunft offen' -and !$views.Primary.IsEnabled) 'Freigabe ohne Modellnachweis'
    $views.Translation.Text = 'Noch eine Korrektur'
    Check-StudioUi ($views.Primary.Content -eq 'Korrektur bestätigen' -and $views.Primary.IsEnabled) 'Bearbeitung ohne Modellnachweis'
    $data[0].provenance = 'verified'
    $data[0].modelOrigin = 'pilot'
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'import'
    Check-StudioUi ($views.Simulation.Visibility -eq 'Visible' -and $views.Origin.Text -match 'Testbetrieb') 'Teststarter eindeutig markieren'
    $data[0].modelOrigin = 'local'
    $data[0].editedTranslations = 1
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'import'
    Check-StudioUi ($views.Simulation.Visibility -eq 'Visible' -and $views.Origin.Text -match 'Text bearbeitet') 'Bearbeitung vom Modellbeleg trennen'
    $data[0].editedTranslations = 0
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'import'
    Check-StudioUi ($views.Primary.Content -eq 'Freigabe prüfen…' -and $views.Primary.IsEnabled) 'Bewusste Freigabe'
    $dialog = New-StudioReleaseDialog $state.job
    Check-StudioUi ($dialog.FindName('BindingLabel').Text -eq $data[0].label) 'Tonspur im Freigabedialog'
    $consent = $dialog.FindName('Consent')
    $confirm = $dialog.FindName('Confirm')
    Check-StudioUi (!$dialog.IsVisible -and !$consent.IsChecked -and !$confirm.IsEnabled) 'Keine voreingestellte Freigabe'
    Check-StudioUi ($dialog.FindName('Final').Text -match 'Warte!' -and $dialog.FindName('Final').Text -notmatch 'Ja!') 'Nur aufgenommene Zeilen'
    $consent.IsChecked = $true
    Check-StudioUi $confirm.IsEnabled 'Bestätigung fehlt'
    $consent.IsChecked = $false
    Check-StudioUi (!$confirm.IsEnabled) 'Widerruf'
    $empty = New-StudioReleaseDialog @{title='Negativkontrolle';rows=@()}
    Check-StudioUi ($empty.FindName('Consent').Content -match 'keine Spur' -and !$empty.FindName('Confirm').IsEnabled) 'Keine Spur entscheiden'
    $views.Translation.Text = 'Warte bitte!'
    Check-StudioUi (!$views.Primary.IsEnabled -and $views.Save.IsEnabled) 'Keine Freigabe geänderter Zeilen'
    '{"ok":false,"validation":false,"error":"Fassung geändert."}' | Set-Content -LiteralPath 'reply.json' -Encoding utf8NoBOM
    Click-StudioButton $views.Save
    $null = Drain-Requests
    Check-StudioUi (!$views.Save.IsEnabled -and !$views.Primary.IsEnabled -and !$views.Filter.IsEnabled -and $views.Notice.Text -match 'Strg\+C') 'Konflikt sperrt Aktionen'
    foreach ($field in $views.Start,$views.End,$views.Translation) {
        $field.SelectAll()
        Check-StudioUi ($field.IsEnabled -and $field.IsReadOnly -and $field.SelectedText -eq $field.Text) 'Lokale Kopie vor Aktualisierung'
    }
    Check-StudioUi ($views.Translation.SelectedText -eq 'Warte bitte!') 'Korrektur durch Konflikt verloren'
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'list'
    Check-StudioUi (!$views.Translation.IsReadOnly) 'Nach Aktualisierung wieder bearbeitbar'
    $views.Translation.Text = 'Bleib hier!'
    '{' | Set-Content -LiteralPath 'reply.json' -Encoding utf8NoBOM
    Click-StudioButton $views.Save
    $null = Drain-Requests
    $views.Translation.SelectAll()
    Check-StudioUi ($views.Translation.IsReadOnly -and $views.Translation.SelectedText -eq 'Bleib hier!' -and !$views.Save.IsEnabled) 'Kopie nach Abbruch'
    Set-StudioSnapshot @{ok=$true;jobs=$data;selected='a'} 'list'
    foreach ($phase in 'approved','sending','deliveryReview','verified','cancelled','stale') {
        $data[1].phase = $phase
        $data[1].detail = 'Zur Wiederherstellung denselben Auftrag erneut öffnen.'
        Show-StudioJob $data[1]
        Check-StudioUi ($views.Primary.Visibility -eq 'Collapsed' -and $views.Cancel.Visibility -eq 'Collapsed') 'Nur Status'
        if ($phase -eq 'verified') {
            Check-StudioUi ($views.Phase.Text -eq 'Zuletzt bestätigt' -and $views.HintText.Text -match 'nicht erneut abgefragt') 'Keine Aussage über aktuellen Serverstand'
        }
        if ($phase -eq 'stale') { Check-StudioUi ($views.Phase.Text -eq 'Quelle prüfen') 'Keine unbelegte Änderung behaupten' }
        if ($phase -in 'cancelled','stale') {
            Check-StudioUi ($views.Detail.Visibility -eq 'Visible' -and $views.Detail.Text -match 'erneut öffnen') 'Wiederherstellungshinweis'
        }
    }
    '{"ok":false,"error":"Fassung hat sich geändert."}' | Set-Content -LiteralPath 'reply.json' -Encoding utf8NoBOM
    Click-StudioButton $views.Refresh
    $null = Drain-Requests
    Check-StudioUi (!$state.available -and $views.Notice.Text -match 'geändert' -and $views.Refresh.IsEnabled) 'Unbestätigter Zustand'
}
`);
    const result = spawnSync('pwsh', ['-NoProfile', '-STA', '-File', 'test.ps1'], {
        cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 30000,
    });
    assert.equal(result.status, 0, result.stderr);
});
