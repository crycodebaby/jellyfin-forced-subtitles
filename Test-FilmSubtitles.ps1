#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$SubtitleFile,
    [Parameter(Mandatory)][ValidateRange(1, 172800)][double]$FilmDurationSeconds
)

$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $SubtitleFile
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$content = $utf8.GetString([IO.File]::ReadAllBytes($file.FullName)).TrimStart([char]0xfeff).Trim()
if (!$content) { throw 'Die Untertiteldatei ist leer.' }

$culture = [Globalization.CultureInfo]::InvariantCulture
$format = "hh\:mm\:ss\,fff"
$blocks = @($content -split '\r?\n[\t ]*\r?\n')
$previousEnd = 0
$firstStart = $null
for ($i = 0; $i -lt $blocks.Count; $i++) {
    $number = $i + 1
    $lines = $blocks[$i] -split '\r?\n'
    if ($lines.Count -lt 3 -or $lines[0] -cne "$number" -or
        $lines[1] -notmatch '^(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})$') {
        throw "Ungültiger SRT-Block $number."
    }

    $start = [TimeSpan]::ParseExact($Matches[1], $format, $culture).TotalMilliseconds
    $end = [TimeSpan]::ParseExact($Matches[2], $format, $culture).TotalMilliseconds
    $cueLines = $lines[2..($lines.Count - 1)]
    if ($start -lt $previousEnd -or $end -le $start -or $end -gt ($FilmDurationSeconds * 1000)) {
        throw "Block $number überschneidet sich oder liegt außerhalb der Filmdauer."
    }
    if ($cueLines.Count -gt 2 -or @($cueLines | Where-Object { !$_.Trim() }).Count) {
        throw "Block $number muss aus einer oder zwei sichtbaren Textzeilen bestehen."
    }
    if ($null -eq $firstStart) { $firstStart = $start }
    $previousEnd = $end
}

$ffmpeg = Join-Path ($env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')) 'ffmpeg.exe'
if (!(Test-Path -LiteralPath $ffmpeg -PathType Leaf)) { throw 'Jellyfins FFmpeg fehlt.' }
$webvtt = & $ffmpeg -nostdin -v error -f srt -i $file.FullName -f webvtt pipe:1
if ($LASTEXITCODE -ne 0 -or @($webvtt | Where-Object { $_ -match ' --> ' }).Count -ne $blocks.Count) {
    throw 'Jellyfins FFmpeg hat nicht alle SRT-Einträge als WebVTT gelesen.'
}

[pscustomobject]@{
    CueCount = $blocks.Count
    FirstCue = [TimeSpan]::FromMilliseconds($firstStart).ToString()
    LastCueEnd = [TimeSpan]::FromMilliseconds($previousEnd).ToString()
    Sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
}
