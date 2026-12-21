#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$InputFile,
    [ValidatePattern('^(auto|[a-z]{2,3})$')][string]$Language = 'auto',
    [ValidateRange(0, 172800)][double]$StartSeconds = 0,
    [ValidateRange(1, 600)][double]$DurationSeconds = 60,
    [ValidateRange(-1, 1024)][int]$AudioStreamIndex = -1,
    [ValidatePattern('^\d{8}-\d{6}-[a-f0-9]{10}$')][string]$RunId,
    [switch]$Cpu,
    [ValidateSet('Turbo', 'LargeV3')][string]$Model = 'Turbo',
    [ValidateSet('Mix', 'Left', 'Right')][string]$Channel = 'Mix',
    [switch]$NoContext,
    [switch]$AllowEmpty
)

$ErrorActionPreference = 'Stop'
$culture = [Globalization.CultureInfo]::InvariantCulture
$ffmpeg = Join-Path ($env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')) 'ffmpeg.exe'
$ffprobe = Join-Path ($env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')) 'ffprobe.exe'
$engine = Join-Path $PSScriptRoot 'tools/whisper-vulkan/whisper-cli.exe'
$modelName = if ($Model -eq 'LargeV3') { 'ggml-large-v3-q5_0.bin' } else { 'ggml-large-v3-turbo-q5_0.bin' }
$modelPath = Join-Path $PSScriptRoot "models/$modelName"
foreach ($dependency in @($ffmpeg, $ffprobe, $engine, $modelPath)) {
    if (!(Test-Path -LiteralPath $dependency -PathType Leaf)) { throw "Datei fehlt: $dependency" }
}

$source = Get-Item -LiteralPath $InputFile
if ($source -isnot [IO.FileInfo]) { throw 'Bitte eine lokale Film- oder Audiodatei angeben.' }
$probe = & $ffprobe -v error -show_entries 'stream=index,codec_type,channels:stream_tags=language,title' -of json -i $source.FullName
if ($LASTEXITCODE -ne 0) { throw 'Die Tonspuren konnten nicht gelesen werden.' }
$audio = @(($probe | ConvertFrom-Json).streams | Where-Object codec_type -eq 'audio')
if ($AudioStreamIndex -eq -1 -and $audio.Count -eq 1) { $AudioStreamIndex = $audio[0].index }
if ($AudioStreamIndex -lt 0 -or $AudioStreamIndex -notin $audio.index) {
    $choices = ($audio | ForEach-Object { "$($_.index) $($_.tags.language) $($_.tags.title)" }) -join '; '
    throw "Bitte den absoluten -AudioStreamIndex wählen. Verfügbare Tonspuren: $choices"
}
$channelArgs = @()
if ($Channel -ne 'Mix') {
    $stream = $audio | Where-Object index -eq $AudioStreamIndex
    if ($stream.channels -ne 2) { throw 'Left und Right setzen eine Stereo-Tonspur voraus.' }
    $channelIndex = if ($Channel -eq 'Left') { 0 } else { 1 }
    $channelArgs = @('-af', "pan=mono|c0=c$channelIndex")
}

$runName = $RunId
if (!$runName) {
    $runName = '{0}-{1}' -f [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'), [guid]::NewGuid().ToString('N').Substring(0, 10)
}
$run = Join-Path $PSScriptRoot "runs/$runName"
[void](New-Item -Path $run -ItemType Directory)
$wav = Join-Path $run 'clip.wav'
$prefix = Join-Path $run 'raw'
$log = Join-Path $run 'whisper.log'
$stopwatch = [Diagnostics.Stopwatch]::StartNew()
& $ffmpeg -hide_banner -loglevel error -nostdin -n -ss $StartSeconds.ToString($culture) -i $source.FullName -map "0:$AudioStreamIndex" -t $DurationSeconds.ToString($culture) @channelArgs -ac 1 -ar 16000 -c:a pcm_s16le $wav
if ($LASTEXITCODE -ne 0) { throw "Audioextraktion fehlgeschlagen: $run" }
$clipDuration = & $ffprobe -v error -show_entries format=duration -of 'default=nokey=1:noprint_wrappers=1' -i $wav
if ($LASTEXITCODE -ne 0 -or !$clipDuration -or [double]::Parse($clipDuration, $culture) -lt 0.1) {
    throw "Ausschnitt ohne verwertbares Audio: $run"
}
$runMs = [math]::Ceiling([double]::Parse($clipDuration, $culture) * 1000)
$cueSlackMs = 100
$startMs = [math]::Round($StartSeconds * 1000)

$whisperArgs = @('-m', $modelPath, '-f', $wav, '-l', $Language, '-osrt', '-ojf', '-of', $prefix, '--print-progress')
if ($Cpu) { $whisperArgs += '--no-gpu' }
if ($NoContext) { $whisperArgs += @('--max-context', '0') }
$quotedArgs = $whisperArgs | ForEach-Object { '"{0}"' -f $_ }
$worker = Start-Process -FilePath $engine -ArgumentList $quotedArgs -WindowStyle Hidden -PassThru `
    -RedirectStandardError $log -RedirectStandardOutput (Join-Path $run 'whisper-output.log')
try {
    @{ Id = $worker.Id; Started = $worker.StartTime.ToUniversalTime().Ticks.ToString() } |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $run 'whisper-process.json') -Encoding utf8
    $worker.WaitForExit()
    if ($worker.ExitCode -ne 0) { throw "Whisper fehlgeschlagen. Log: $log" }
} finally {
    if (!$worker.HasExited) { $worker.Kill() }
    $worker.Dispose()
}
$backendEvidence = Get-Content -LiteralPath $log -Raw
if (!$Cpu -and $backendEvidence -notmatch 'whisper_backend_init_gpu: using Vulkan\d+ backend') {
    throw "Vulkan-Ausführung nicht nachgewiesen. Log: $log"
}
$srt = [string](Get-Content -LiteralPath "$prefix.srt" -Raw)
$data = Get-Content -LiteralPath "$prefix.json" -Raw | ConvertFrom-Json
$segments = @($data.transcription | Where-Object { $_ -and $_.text.Trim() })
$blocks = @($srt.Trim() -split '\r?\n\s*\r?\n')
if ($AllowEmpty -and !$segments.Count -and !$srt.Trim()) {
    $blocks = @()
} elseif (!$segments.Count -or $segments.Count -ne $blocks.Count) {
    throw "Keine lesbaren oder übereinstimmenden SRT- und JSON-Segmente: $run"
}

$format = "hh\:mm\:ss\,fff"
$i = 0
$lastEnd = 0
$filmCues = foreach ($block in $blocks) {
    $lines = $block -split '\r?\n'
    $segment = $segments[$i]
    $i++
    if ($lines.Count -lt 3 -or $lines[0] -ne "$i" -or $lines[1] -notmatch '^(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})$') {
        throw "Ungültige SRT-Struktur in Zeile $i. Rohdaten: $run"
    }
    $from = [TimeSpan]::ParseExact($Matches[1], $format, $culture).TotalMilliseconds
    $to = [TimeSpan]::ParseExact($Matches[2], $format, $culture).TotalMilliseconds
    $lineText = ($lines[2..($lines.Count - 1)] -join "`n").Trim()
    if (!$lineText -or $from -lt $lastEnd -or $to -le $from -or $to -gt ($runMs + $cueSlackMs) -or
        $from -ne $segment.offsets.from -or $to -ne $segment.offsets.to -or
        ($lineText -replace '\s+', ' ') -cne ($segment.text.Trim() -replace '\s+', ' ')) {
        throw "Ungültige oder abweichende Zeitmarke/Text in SRT-Eintrag $i. Rohdaten: $run"
    }
    $lastEnd = $to
    $filmFrom = [TimeSpan]::FromMilliseconds($from + $startMs)
    $filmTo = [TimeSpan]::FromMilliseconds($to + $startMs)
    $filmRange = '{0:00}:{1:mm\:ss\,fff} --> {2:00}:{3:mm\:ss\,fff}' -f [math]::Floor($filmFrom.TotalHours), $filmFrom, [math]::Floor($filmTo.TotalHours), $filmTo
    "$i`r`n$filmRange`r`n$lineText`r`n"
}
$filmCues -join "`r`n" | Set-Content -LiteralPath (Join-Path $run 'film-time.srt') -Encoding utf8
[ordered]@{
    Source = $source.Name
    AudioStreamIndex = $AudioStreamIndex
    StartMs = $startMs
    ClipDurationMs = $runMs
    Language = $Language
    DetectedLanguage = $data.result.language
    Backend = $(if ($Cpu) { 'CPU' } else { 'Vulkan' })
    Model = $modelName
    Channel = $Channel
    NoContext = [bool]$NoContext
    CueCount = $i
    ElapsedSeconds = [math]::Round($stopwatch.Elapsed.TotalSeconds, 2)
    Review = 'pending'
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $run 'run.json') -Encoding utf8
Write-Output $run
