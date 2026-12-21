#requires -Version 7.0
param(
    [switch]$SelfTest,
    [string]$InputFile,
    [ValidatePattern('^(auto|[a-z]{2,3})$')][string]$Language = 'auto',
    [ValidateRange(0, 172800)][double]$StartSeconds = 0,
    [ValidateRange(1, 600)][int]$DurationSeconds = 60,
    [ValidateRange(-1, 1024)][int]$AudioStreamIndex = -1,
    [switch]$AutoStart,
    [switch]$LibrarySelfTest,
    [switch]$Ausschnitt
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
. (Join-Path $PSScriptRoot 'whisper-library.ps1')
if ($LibrarySelfTest) {
    Show-WhisperLibrary $null -Verify -VerifyStatus $InputFile
    return
}
if (!$Ausschnitt -and !$SelfTest -and !$InputFile) {
    Show-WhisperLibrary $null
    return
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WhisperProcessControl {
    [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr process);
    [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr process);
}
'@

$script:run = $null
$script:controller = $null
$script:stopping = $false
$script:paused = $false
$script:meter = $null
$script:measuredId = 0
$script:memoryText = ''
$script:finalStatus = 'Bereit'
$script:selfTestStage = 0
$script:selfTestError = ''
$script:selfTestClock = [Diagnostics.Stopwatch]::StartNew()
$script:autoStartAt = $null
$enginePath = Join-Path $PSScriptRoot 'tools/whisper-vulkan/whisper-cli.exe'
$runner = Join-Path $PSScriptRoot 'run-whisper.ps1'
$culture = [Globalization.CultureInfo]::InvariantCulture

$form = [Windows.Forms.Form]::new()
$form.Text = 'Jellyfin Forced Subtitles · Whisper-Monitor'
$form.ClientSize = [Drawing.Size]::new(822, 640)
$form.MinimumSize = [Drawing.Size]::new(838, 620)
$form.StartPosition = 'CenterScreen'
$form.AutoScaleMode = 'Dpi'
$form.Font = [Drawing.Font]::new('Segoe UI', 11)
$form.BackColor = [Drawing.ColorTranslator]::FromHtml('#141820')
$form.ForeColor = [Drawing.ColorTranslator]::FromHtml('#F6F1EB')
$surface = [Drawing.ColorTranslator]::FromHtml('#232B38')
$muted = [Drawing.ColorTranslator]::FromHtml('#C1CDDA')
$accent = [Drawing.ColorTranslator]::FromHtml('#FFD28B')

function Add-Control($type, $text, $x, $y, $width, $height) {
    $item = New-Object "System.Windows.Forms.$type"
    $item.Text = $text
    $item.Bounds = [Drawing.Rectangle]::new($x, $y, $width, $height)
    if ($type -eq 'Button') {
        $item.FlatStyle = 'Flat'
        $item.BackColor = $surface
        $item.ForeColor = $form.ForeColor
        $item.FlatAppearance.BorderColor = [Drawing.ColorTranslator]::FromHtml('#4D5C71')
    }
    if ($type -in @('TextBox', 'NumericUpDown', 'ComboBox')) {
        $item.BackColor = $surface
        $item.ForeColor = $form.ForeColor
    }
    $form.Controls.Add($item)
    return $item
}

$title = Add-Control Label 'Whisper-Monitor' 24 18 670 38
$title.Font = [Drawing.Font]::new('Segoe UI Semibold', 23)
$libraryButton = Add-Control Button 'Jellyfin-Filme und Warteschlange' 489 20 307 36
$libraryButton.Anchor = 'Top,Right'
$null = Add-Control Label 'Film oder Audiodatei' 24 71 420 23
$file = Add-Control TextBox '' 24 96 608 32
$file.Anchor = 'Top, Left, Right'
$browse = Add-Control Button 'Auswählen…' 644 94 152 33
$browse.Anchor = 'Top, Right'
$null = Add-Control Label 'Start (Sek.)' 24 144 128 22
$null = Add-Control Label 'Länge (Sek.)' 171 144 125 22
$null = Add-Control Label 'Sprache' 318 144 130 22
$null = Add-Control Label 'Tonspurindex' 470 144 150 22
$startAt = Add-Control NumericUpDown '' 24 172 125 31
$startAt.Maximum = 172800
$startAt.DecimalPlaces = 1
$duration = Add-Control NumericUpDown '' 171 172 125 31
$duration.Minimum = 1
$duration.Maximum = 600
$duration.Value = 60
$lang = Add-Control ComboBox '' 318 172 130 31
$lang.Items.AddRange(@('auto', 'de', 'fr', 'en', 'it', 'es'))
$lang.Text = 'auto'
$track = Add-Control NumericUpDown '' 470 172 130 31
$track.Minimum = -1
$track.Maximum = 1024
$track.Value = -1
$hint = Add-Control Label 'Bei einer Tonspur kann der Index auf −1 bleiben. Das Ergebnis ist ein Rohtranskript.' 24 213 770 26
$hint.ForeColor = $muted
$launch = Add-Control Button 'Transkription starten' 24 249 199 39
$launch.BackColor = $accent
$launch.ForeColor = $form.BackColor
$pauseButton = Add-Control Button 'Pausieren' 235 249 133 39
$stopButton = Add-Control Button 'Stoppen und entladen' 380 249 222 39
$folderButton = Add-Control Button 'Laufordner öffnen' 614 249 182 39
$example = Add-Control Button 'Sprachprobe wählen' 624 167 172 34
$example.Anchor = 'Top, Right'
$status = Add-Control Label 'Bereit' 24 308 770 35
$status.Font = [Drawing.Font]::new('Segoe UI Semibold', 18)
$status.ForeColor = $accent
$gpu = Add-Control Label 'Whisper belegt keinen GPU-Speicher.' 24 346 770 26
$gpu.ForeColor = $muted
$gpu.Anchor = 'Top, Left, Right'
$progress = Add-Control ProgressBar '' 24 384 772 13
$progress.Anchor = 'Top, Left, Right'
$logTitle = Add-Control Label 'Live-Protokoll' 24 418 680 25
$logTitle.ForeColor = $muted
$logView = Add-Control TextBox '' 24 449 772 168
$logView.ReadOnly = $true
$logView.Multiline = $true
$logView.WordWrap = $false
$logView.ScrollBars = 'Both'
$logView.Font = [Drawing.Font]::new('Consolas', 10)
$logView.Anchor = 'Top, Bottom, Left, Right'

function Get-WhisperChild {
    if (!$script:run) { return }
    $processFile = Join-Path $script:run 'whisper-process.json'
    try {
        $identity = Get-Content -LiteralPath $processFile -Raw | ConvertFrom-Json
        $candidate = Get-Process -Id $identity.Id -ErrorAction Stop
        if ($candidate.Path -eq $enginePath -and $candidate.StartTime.ToUniversalTime().Ticks.ToString() -eq $identity.Started) {
            return $candidate
        }
    } catch { return }
}

function Set-Paused([bool]$value) {
    $child = Get-WhisperChild
    if (!$child) { return }
    try {
        $result = if ($value) { [WhisperProcessControl]::NtSuspendProcess($child.Handle) }
                  else { [WhisperProcessControl]::NtResumeProcess($child.Handle) }
        if ($result -ne 0) { throw ('Windows-Prozessstatus {0:X8}' -f $result) }
        $script:paused = $value
    } finally { $child.Dispose() }
}

function Stop-Transcription {
    $script:stopping = $true
    $script:paused = $false
    $child = Get-WhisperChild
    try {
        if ($script:controller -and !$script:controller.HasExited) { $script:controller.Kill($true) }
        if ($child -and !$child.HasExited) { $child.Kill() }
    } finally { if ($child) { $child.Dispose() } }
}

function Start-Transcription {
    $script:autoStartAt = $null
    $media = Get-Item -LiteralPath $file.Text
    if ($media -isnot [IO.FileInfo]) { throw 'Bitte eine Datei auswählen.' }
    if ($lang.Text -notmatch '^(auto|[a-z]{2,3})$') { throw 'Bitte auto oder einen Sprachcode eingeben.' }
    $id = '{0}-{1}' -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'), [guid]::NewGuid().ToString('N').Substring(0, 10)
    $script:run = Join-Path $PSScriptRoot "runs/$id"
    $script:paused = $false
    $script:stopping = $false
    $script:memoryText = ''
    $script:measuredId = 0
    $script:finalStatus = 'Tonspur prüfen und Ausschnitt vorbereiten…'
    $logView.Text = ''
    $info = [Diagnostics.ProcessStartInfo]::new((Join-Path $PSHOME 'pwsh.exe'))
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $arguments = @('-NoProfile', '-NonInteractive', '-File', $runner, '-InputFile', $media.FullName, '-RunId', $id,
        '-Language', $lang.Text, '-AudioStreamIndex', "$($track.Value)", '-StartSeconds', $startAt.Value.ToString($culture),
        '-DurationSeconds', $duration.Value.ToString($culture))
    foreach ($arg in $arguments) { $info.ArgumentList.Add($arg) }
    $script:controller = [Diagnostics.Process]::Start($info)
    $script:workerErrors = $script:controller.StandardError.ReadToEndAsync()
    $script:workerOutput = $script:controller.StandardOutput.ReadToEndAsync()
    Update-Monitor
}

function Read-Memory([int]$processId) {
    if ($script:meter -and $script:meterTask.IsCompleted) {
        try {
            $reading = @($script:meter.EndInvoke($script:meterTask))
            if ($reading.Count -and $script:measuredId -eq $processId) {
                $script:memoryText = '{0:N0} MiB dediziert (Whisper-Prozess)' -f ([double]$reading[0] / 1MB)
            }
        } finally {
            $script:meter.Dispose()
            $script:meter = $null
        }
    }
    if (!$script:meter -and $processId -gt 0) {
        $script:measuredId = $processId
        $script:meter = [powershell]::Create()
        [void]$script:meter.AddScript({
            param($targetId)
            $sample = Get-Counter '\GPU Process Memory(*)\Dedicated Usage' -ErrorAction SilentlyContinue
            $processSamples = @($sample.CounterSamples | Where-Object { $_.InstanceName -like "pid_${targetId}_*" -and $_.Status -eq 0 })
            if ($processSamples.Count) { ($processSamples | Measure-Object -Property CookedValue -Sum).Sum }
        }).AddArgument($processId)
        $script:meterTask = $script:meter.BeginInvoke()
    }
}

function Update-Monitor {
    $active = $null -ne $script:controller
    $child = Get-WhisperChild
    try {
        if ($active -and $script:controller.HasExited -and !$child) {
            $code = $script:controller.ExitCode
            $failure = $script:workerErrors.GetAwaiter().GetResult().Trim()
            $script:controller.Dispose()
            $script:controller = $null
            $active = $false
            $script:paused = $false
            $script:finalStatus = if ($script:stopping) { 'Gestoppt · Modell entladen' }
                elseif ($code -eq 0) { 'Fertig · Modell entladen' } else { 'Lauf fehlgeschlagen' }
            if (!$script:stopping -and $code -ne 0) { $logView.Text = $failure }
        }

        $launch.Enabled = !$active
        $libraryButton.Enabled = !$active
        $browse.Enabled = !$active
        $example.Enabled = !$active
        $pauseButton.Enabled = $active -and $null -ne $child -and !$script:stopping
        $pauseButton.Text = if ($script:paused) { 'Fortsetzen' } else { 'Pausieren' }
        $stopButton.Enabled = $active -and !$script:stopping
        $folderButton.Enabled = $script:run -and (Test-Path -LiteralPath $script:run -PathType Container)

        if (!$active) {
            $status.Text = $script:finalStatus
            $progress.Style = 'Continuous'
            $progress.Value = if ($status.Text.StartsWith('Fertig')) { 100 } else { 0 }
            $gpu.Text = 'Kein aktiver Whisper-Prozess aus diesem Fenster.'
            Read-Memory 0
            return
        }

        $log = [string](Get-Content -LiteralPath (Join-Path $script:run 'whisper.log') -Raw -ErrorAction SilentlyContinue)
        $lines = @(Get-Content -LiteralPath (Join-Path $script:run 'whisper-output.log') -Tail 16 -ErrorAction SilentlyContinue)
        $reports = @(($log -split '\r?\n') | Where-Object { $_ -match 'total size|using Vulkan|processing |progress =|error:' } | Select-Object -Last 8)
        $lastLines = ($reports + $lines) -join "`r`n"
        if ($lastLines -and $lastLines -cne $logView.Text) {
            $logView.Text = $lastLines
            $logView.SelectionStart = $logView.TextLength
            $logView.ScrollToCaret()
        }
        $processId = if ($child) { $child.Id } else { 0 }
        Read-Memory $processId
        $modelOnGpu = $log -match 'Vulkan\d+ total size\s*=\s*([\d.]+) MB'
        $modelMemory = if ($modelOnGpu) { $Matches[1] }
        $transcribing = $log -match 'main: processing '
        $status.Text = if ($script:stopping) { 'Stoppt und entlädt…' }
            elseif ($script:paused) { 'Pausiert · Modell bleibt geladen' }
            elseif ($transcribing -and $child) { 'Transkription läuft' }
            elseif ($child) { 'Whisper und Modell werden geladen…' }
            elseif ($log) { 'Untertitel werden geprüft…' }
            else { 'Tonspur prüfen und Ausschnitt vorbereiten…' }
        $gpu.Text = if (!$child) { 'Whisper belegt momentan keinen GPU-Speicher.' }
            elseif ($script:memoryText) { "Vulkan · $($script:memoryText)" }
            elseif ($modelOnGpu) { "Vulkan · Modellpuffer $modelMemory MB laut Whisper" }
            else { 'GPU-Speicher wird ermittelt…' }
        $progressMatches = [regex]::Matches($log, 'progress\s*=\s*(\d{1,3})%')
        if ($progressMatches.Count) {
            $progress.Style = 'Continuous'
            $progress.Value = [math]::Min(100, [int]$progressMatches[-1].Groups[1].Value)
        } else {
            $progress.Style = if ($script:paused) { 'Continuous' } else { 'Marquee' }
        }
    } finally { if ($child) { $child.Dispose() } }
}

$browse.Add_Click({
    $dialog = [Windows.Forms.OpenFileDialog]::new()
    try {
        $dialog.Filter = 'Film und Audio|*.mp4;*.mkv;*.avi;*.m4v;*.wav;*.mp3;*.m4a;*.flac|Alle Dateien|*.*'
        if ($dialog.ShowDialog($form) -eq 'OK') { $file.Text = $dialog.FileName }
    } finally { $dialog.Dispose() }
})
$example.Add_Click({
    $file.Text = Join-Path $PSScriptRoot 'samples/jfk.wav'
    $startAt.Value = 0
    $duration.Value = 11
    $lang.Text = 'en'
    $track.Value = -1
})
$launch.Add_Click({
    try { Start-Transcription }
    catch { $status.Text = 'Start nicht möglich'; $logView.Text = $_.Exception.Message }
})
$pauseButton.Add_Click({ try { Set-Paused (!$script:paused); Update-Monitor } catch { $logView.Text = $_.Exception.Message } })
$stopButton.Add_Click({ try { Stop-Transcription; Update-Monitor } catch { $logView.Text = $_.Exception.Message } })
$folderButton.Add_Click({ Invoke-Item -LiteralPath $script:run })
$libraryButton.Add_Click({
    try { Show-WhisperLibrary $form }
    catch { $logView.Text = $_.Exception.Message }
})
$timer = [Windows.Forms.Timer]::new()
$timer.Interval = 250
$timer.Add_Tick({
    try {
        if ($script:autoStartAt) {
            $remaining = ($script:autoStartAt - [DateTime]::UtcNow).TotalSeconds
            if ($remaining -le 0) { $launch.PerformClick() }
            else { $script:finalStatus = "Start in $([math]::Ceiling($remaining)) Sek. …" }
        }
        Update-Monitor
        if ($SelfTest) {
            if ($script:selfTestClock.Elapsed.TotalSeconds -gt 35) { throw "Monitor-Test in Phase $script:selfTestStage abgelaufen. $($status.Text)" }
            if ($script:selfTestStage -eq 0 -and $status.Text -eq 'Transkription läuft') {
                $pauseButton.PerformClick()
                if (!$script:paused -or !$status.Text.StartsWith('Pausiert')) { throw 'Pause fehlt.' }
                $script:selfTestStage = 1
            } elseif ($script:selfTestStage -eq 1) {
                $pauseButton.PerformClick()
                if ($script:paused) { throw 'Fortsetzen fehlgeschlagen.' }
                $script:selfTestStage = 2
            } elseif ($script:selfTestStage -eq 2 -and $pauseButton.Enabled) {
                $stopButton.PerformClick()
                $script:selfTestStage = 3
            } elseif ($script:selfTestStage -eq 3 -and !$script:controller) {
                if ($status.Text -ne 'Gestoppt · Modell entladen' -or (Get-WhisperChild)) { throw 'Whisper-Prozess nicht beendet.' }
                $example.PerformClick()
                $launch.PerformClick()
                $script:selfTestStage = 4
            } elseif ($script:selfTestStage -eq 4 -and !$script:controller) {
                if ($status.Text -ne 'Fertig · Modell entladen' -or !(Test-Path -LiteralPath (Join-Path $script:run 'film-time.srt'))) { throw "Zweiter Lauf fehlgeschlagen: $($logView.Text)" }
                $script:selfTestStage = 5
                $form.Close()
            }
        }
    } catch {
        $logView.Text = $_.Exception.Message
        if ($SelfTest) { $script:selfTestError = $_.Exception.Message; $form.Close() }
    }
})
$form.Add_Shown({
    if ($SelfTest) {
        $form.Opacity = 0
        $file.Text = Join-Path $PSScriptRoot 'runs/gpu-proof/repeat.wav'
        $duration.Value = 33
        $lang.Text = 'en'
        $launch.PerformClick()
    } elseif ($InputFile) {
        $file.Text = $InputFile
        $startAt.Value = $StartSeconds
        $duration.Value = $DurationSeconds
        $lang.Text = $Language
        $track.Value = $AudioStreamIndex
        if ($AutoStart) { $script:autoStartAt = [DateTime]::UtcNow.AddSeconds(5) }
    }
    $timer.Start()
})
$form.Add_FormClosing({
    $timer.Stop()
    if ($script:controller) { Stop-Transcription }
    if ($script:meter) { $script:meter.Stop(); $script:meter.Dispose() }
})
[void]$form.ShowDialog()
$timer.Dispose()
$form.Dispose()
if ($SelfTest) {
    if ($script:selfTestStage -ne 5) { throw "Monitor-Test fehlgeschlagen: $script:selfTestError" }
    'Monitor-Test: Vulkan-Lauf pausiert, fortgesetzt und gestoppt. Neuer Lauf fertig, GPU-Prozess freigegeben.'
}
