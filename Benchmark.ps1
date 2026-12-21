#requires -Version 7.2
[CmdletBinding(DefaultParameterSetName='Measure')]
param(
    [Parameter(ParameterSetName='Measure')]
    [ValidateNotNullOrEmpty()][ValidateRange(1,16)][int[]]$BatchSize = @(1,4,8,16),
    [Parameter(ParameterSetName='Measure')]
    [ValidateRange(1,5)][int]$Rounds = 1,
    [Parameter(Mandatory, ParameterSetName='Summary')]
    [ValidateNotNullOrEmpty()][string[]]$ResultsCsv,
    [Parameter(Mandatory, ParameterSetName='Film')]
    [ValidateNotNullOrEmpty()][string]$FilmFolder
)
$ErrorActionPreference = 'Stop'
$culture = [Globalization.CultureInfo]::InvariantCulture

# Accept legacy German CSV decimals and invariant decimals. Do not accept thousands
# separators, NaN or Infinity. A missing measurement must never turn into zero.
function Read-Metric($Value, [string]$Name) {
    $number = 0.0
    if ($Value -is [array] -or $Value -is [bool] -or
        ![double]::TryParse(([string]$Value).Replace(',','.'), [Globalization.NumberStyles]::Float, $culture, [ref]$number) -or
        ![double]::IsFinite($number) -or $number -lt 0) {
        throw "Ungültiger Messwert für $Name."
    }
    return $number
}

function Get-BenchmarkSummary([object[]]$Rows) {
    if (!$Rows.Count) { throw 'Keine Messwerte gefunden.' }
    $measurements = foreach ($row in $Rows) {
        $size = Read-Metric $row.Clips 'Clips'
        $exact = Read-Metric $row.ExactEnglish 'ExactEnglish'
        $wall = Read-Metric $row.Seconds 'Seconds'
        $audio = Read-Metric $row.AudioSeconds 'AudioSeconds'
        if ($size -lt 1 -or $size -gt 16 -or $size % 1 -or $exact % 1 -or $exact -gt $size -or
            $wall -le 0 -or $audio -ne 11 * $size) {
            throw 'Messwerte passen nicht zur JFK-Referenz.'
        }
        $speed = $audio / $wall
        if (![double]::IsFinite($speed)) { throw 'Ungültiger Durchsatz.' }
        [pscustomobject]@{ Size = [int]$size; Exact = $exact; Speed = $speed }
    }
    $groups = foreach ($group in ($measurements | Group-Object Size)) {
        $rates = @($group.Group.Speed | Sort-Object)
        $mid = [int][Math]::Floor($rates.Count / 2)
        $median = if ($rates.Count % 2) { $rates[$mid] } else { ($rates[$mid - 1] + $rates[$mid]) / 2 }
        $matched = ($group.Group | Measure-Object Exact -Sum).Sum
        $total = $group.Count * $group.Group[0].Size
        [pscustomobject]@{
            BatchSize = $group.Group[0].Size
            Runs = $group.Count
            TotalClips = $total
            ExactEnglish = $matched
            AllExact = $matched -eq $total
            MinRealtime = [Math]::Round($rates[0], 3)
            MedianRealtime = [Math]::Round($median, 3)
            MaxRealtime = [Math]::Round($rates[-1], 3)
        }
    }
    $ranked = @($groups | Where-Object AllExact | Sort-Object @{Expression='MedianRealtime';Descending=$true}, BatchSize)
    [pscustomobject]@{
        Scope = 'JFK · Whisper Vulkan · ohne FFmpeg und Übersetzung'
        FastestExactBatch = if ($ranked.Count) { $ranked[0].BatchSize }
        Groups = @($groups | Sort-Object BatchSize)
    }
}

# Report work done, not unique duration of the film. Reprocessing an identical
# segment incurs a second cost. Count failed groups separately, never as silence.
function Get-FilmThroughput([string]$Folder) {
    $base = Get-Item -LiteralPath $Folder
    if (!$base.PSIsContainer -or $base.LinkType) { throw 'Echten Analyseordner angeben.' }
    $folders = @(Get-ChildItem -LiteralPath $base.FullName -Directory -Filter 'whisper-*')
    if (!$folders.Count) { throw 'Keine Whisper-Gruppen gefunden.' }
    $prep = $infer = $core = 0.0
    $valid = $invalid = $legacy = $incomplete = $probes = 0
    foreach ($item in $folders) {
        try {
            if ($item.LinkType) { throw 'Verknüpfung' }
            $info = Get-Item -LiteralPath (Join-Path $item.FullName 'gruppe.json')
            if ($info.LinkType -or $info.Length -gt 1MB) { throw 'Ungültiges Protokoll' }
            $record = Get-Content -LiteralPath $info.FullName -Raw | ConvertFrom-Json -NoEnumerate
            if ($record -isnot [pscustomobject] -or $record.planned -isnot [array] -or
                $record.completed -isnot [array] -or !$record.planned.Count -or
                $record.interrupted -isnot [bool] -or $record.gpu -isnot [bool]) { throw 'Ungültige Gruppe' }
            if ($record.interrupted -or !$record.gpu -or $null -eq $record.exitCode -or $record.exitCode -ne 0 -or
                $record.completed.Count -ne $record.planned.Count) { $incomplete++; continue }
            $previous = -1
            for ($i=0; $i -lt $record.planned.Count; $i++) {
                $start = $record.planned[$i]
                if ($start -isnot [long] -or $record.completed[$i] -isnot [long] -or
                    $start -le $previous -or $record.completed[$i] -ne $start) { throw 'Ungültige Filmzeiten' }
                $previous = $start
            }
            if ($null -eq $record.preparationMs -and $null -eq $record.inferenceMs -and $null -eq $record.coreDurationMs) {
                $legacy++; continue
            }
            $a = Read-Metric $record.preparationMs 'preparationMs'
            $b = Read-Metric $record.inferenceMs 'inferenceMs'
            $c = Read-Metric $record.coreDurationMs 'coreDurationMs'
            $isProbe = $record.probe -is [bool] -and $record.probe
            if ($b -le 0 -or (($c -eq 0) -ne $isProbe) -or $c -gt 172800000 -or $a -gt 172800000 -or $b -gt 172800000) {
                throw 'Ungültige Dauer'
            }
            if ($isProbe) { $probes++ }
            $prep += $a
            $infer += $b
            $core += $c
            $valid++
        } catch { $invalid++ }
    }
    [pscustomobject]@{
        Scope = 'Tonvorbereitung und Whisper inkl. Kontrollfenstern · ohne Übersetzung'
        MeasuredGroups = $valid
        ProbeGroups = $probes
        IncompleteGroups = $incomplete
        LegacyGroups = $legacy
        InvalidGroups = $invalid
        CoreSeconds = [Math]::Round($core / 1000, 3)
        PreparationSeconds = [Math]::Round($prep / 1000, 3)
        InferenceSeconds = [Math]::Round($infer / 1000, 3)
        PreparationPercent = if ($valid) { [Math]::Round(100 * $prep / ($prep + $infer), 1) }
        Realtime = if ($core -gt 0) { [Math]::Round($core / ($prep + $infer), 3) }
    }
}

# Offline modes deliberately exit before looking up any executable or model.
if ($PSCmdlet.ParameterSetName -eq 'Film') { Get-FilmThroughput $FilmFolder; return }
if ($PSCmdlet.ParameterSetName -eq 'Summary') {
    $rows = foreach ($path in ($ResultsCsv | Select-Object -Unique)) {
        $table = @(Import-Csv -LiteralPath $path)
        if (!$table.Count) { throw "Keine Messwerte in $path." }
        $table
    }
    Get-BenchmarkSummary @($rows)
    return
}

$engine = Join-Path $PSScriptRoot 'tools/whisper-vulkan/whisper-cli.exe'
$model = Join-Path $PSScriptRoot 'models/ggml-large-v3-turbo-q5_0.bin'
$sample = Join-Path $PSScriptRoot 'samples/jfk.wav'
if (!(Test-Path -LiteralPath $engine) -or !(Test-Path -LiteralPath $model) -or
    !(Test-Path -LiteralPath $sample)) { throw 'Bitte zuerst Setup.ps1 ausführen.' }
if ((Get-FileHash -LiteralPath $sample).Hash -ne '59DFB9A4ACB36FE2A2AFFC14BACBEE2920FF435CB13CC314A08C13F66BA7860E') {
    throw 'Sprachprobe entspricht nicht der Referenz.'
}
$reference = 'and so my fellow americans ask not what your country can do for you ask what you can do for your country'
$output = Join-Path $PSScriptRoot "runs/benchmark-$([guid]::NewGuid())"
[void][IO.Directory]::CreateDirectory($output)

function Measure-Group([int]$Size, [int]$Round) {
    $prefix = Join-Path $output "$Round-$Size"
    $info = [Diagnostics.ProcessStartInfo]::new($engine)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardError = $info.RedirectStandardOutput = $true
    foreach ($arg in '-m',$model,'-l','auto','--max-context','0','-ojf') { $info.ArgumentList.Add($arg) }
    for ($i=0; $i -lt $Size; $i++) {
        foreach ($arg in '-f',$sample,'-of',"$prefix-$i") { $info.ArgumentList.Add($arg) }
    }
    # Sample only this process. A missing Windows GPU counter is reported as null.
    $meter = $child = $null
    $peakGpu = $null
    $peakRam = 0L
    try {
        $meter = [PowerShell]::Create()
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $child = [Diagnostics.Process]::Start($info)
        $stderr = $child.StandardError.ReadToEndAsync()
        $stdout = $child.StandardOutput.ReadToEndAsync()
        [void]$meter.AddScript({
            param($workerId)
            $ErrorActionPreference = 'SilentlyContinue'
            while (Get-Process -Id $workerId) {
                $counters = Get-Counter '\GPU Process Memory(*)\Dedicated Usage'
                $values = @($counters.CounterSamples | Where-Object { $_.InstanceName -like "pid_${workerId}_*" -and $_.Status -eq 0 })
                if ($values.Count) { ($values | Measure-Object CookedValue -Sum).Sum }
                Start-Sleep -Milliseconds 250
            }
        }).AddArgument($child.Id)
        $task = $meter.BeginInvoke()
        while (!$child.WaitForExit(100)) {
            if ($clock.Elapsed.TotalSeconds -gt (60 + 60 * $Size)) { throw 'Zeitlimit für Sprachprobe erreicht.' }
            $child.Refresh()
            try { $peakRam = [Math]::Max($peakRam, $child.PeakWorkingSet64) }
            catch { if (!$child.HasExited) { throw } }
        }
        $clock.Stop()
        $log = $stderr.GetAwaiter().GetResult()
        [void]$stdout.GetAwaiter().GetResult()
        [IO.File]::WriteAllText("$prefix.log",$log)
        if ($child.ExitCode -ne 0 -or $log -notmatch 'whisper_backend_init_gpu: using Vulkan\d+ backend') {
            throw "Keine bestätigte Vulkan-Ausführung. Siehe $prefix.log"
        }
        if ($task.AsyncWaitHandle.WaitOne(2500)) {
            $peakGpu = ($meter.EndInvoke($task) | Measure-Object -Maximum).Maximum
        }
    } finally {
        if ($child) {
            if (!$child.HasExited) { $child.Kill() }
            $child.Dispose()
        }
        if ($meter) { $meter.Dispose() }
    }
    $exact = 0
    $seconds = 0.0
    for ($i = 0; $i -lt $Size; $i++) {
        $result = Get-Content -LiteralPath "$prefix-$i.json" -Raw | ConvertFrom-Json
        $words = (($result.transcription.text -join ' ').ToLowerInvariant() -replace '[^a-z]+',' ').Trim()
        if ($result.result.language -eq 'en' -and $words -eq $reference) { $exact++ }
    }
    $clips = [regex]::Matches($log, '\((\d+) samples, [\d.]+ sec\)')
    if ($clips.Count -ne $Size) { throw "Unerwartete Anzahl an Abschnitten. Siehe $prefix.log" }
    foreach ($clip in $clips) { $seconds += [double]::Parse($clip.Groups[1].Value,$culture) / 16000 }
    [pscustomobject]@{
        Round = $Round
        Clips = $Size
        Seconds = [Math]::Round($clock.Elapsed.TotalSeconds, 3)
        AudioSeconds = [Math]::Round($seconds, 3)
        Realtime = [Math]::Round($seconds / $clock.Elapsed.TotalSeconds, 2)
        ExactEnglish = $exact
        PeakRamMiB = if ($peakRam) { [Math]::Round($peakRam / 1MB, 1) }
        PeakGpuMiB = if ($peakGpu) { [Math]::Round($peakGpu / 1MB, 1) }
    }
}

# Each group pays one process and model startup. Alternate order to limit warm-cache bias.
$sizes = @($BatchSize | Select-Object -Unique)
for ($round=1; $round -le $Rounds; $round++) {
    foreach ($size in $sizes) {
        $row = Measure-Group $size $round
        $csv = Join-Path $output 'results.csv'
        $row | Export-Csv -LiteralPath $csv -Append
        $row
    }
    [array]::Reverse($sizes)
}
$summary = Get-BenchmarkSummary @(Import-Csv -LiteralPath $csv)
$summary | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $output 'summary.json') -Encoding utf8
Write-Information "Messwerte und Protokolle: $output" -InformationAction Continue
