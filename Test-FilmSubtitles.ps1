#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$SubtitleFile,
    [Parameter(Mandatory)][ValidateRange(1, 172800)][double]$FilmDurationSeconds
)

$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $SubtitleFile -Force
if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Reguläre Untertiteldatei ohne Verknüpfung erwartet.'
}
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$bytes = [IO.File]::ReadAllBytes($file.FullName)
try { $content = $utf8.GetString($bytes) }
catch { throw 'Die Untertiteldatei muss gültiges UTF-8 enthalten.' }
$content = ($content -replace '^\uFEFF', '' -replace '\r\n', "`n").TrimEnd([char]10)
if ([string]::IsNullOrWhiteSpace($content)) { throw 'Die Untertiteldatei ist leer.' }
if ($content -match '[\x00-\x08\x0B-\x1F\x7F-\x9F\u2028\u2029\uFEFF]') {
    throw 'Die Untertiteldatei enthält unzulässige Steuerzeichen oder Zeilenumbrüche.'
}

function ConvertTo-CueMilliseconds([string]$Stamp) {
    # Hours in SRT are cumulative. TimeSpan.ParseExact("hh") stops at 23.
    return ([int]$Stamp.Substring(0,2) * 3600000 + [int]$Stamp.Substring(3,2) * 60000 +
        [int]$Stamp.Substring(6,2) * 1000 + [int]$Stamp.Substring(9,3))
}

$stampPattern = '[0-9]{2}:[0-5][0-9]:[0-5][0-9],[0-9]{3}'
$timingPattern = "^($stampPattern) --> ($stampPattern)$"
$blocks = @($content -split '\n[\t ]*\n')
$previousEnd = 0
$firstStart = $null
# The caller supplies milliseconds divided by 1000. Avoid float noise at film end.
$durationMs = [Math]::Floor($FilmDurationSeconds * 1000 + 0.000001)
if (![double]::IsFinite($FilmDurationSeconds)) { throw 'Ungültige Filmdauer.' }
$expected = [Collections.Generic.List[string]]::new()
for ($i = 0; $i -lt $blocks.Count; $i++) {
    $number = $i + 1
    $lines = $blocks[$i] -split '\n'
    if ($lines.Count -lt 3 -or $lines[0] -cne "$number" -or $lines[1] -notmatch $timingPattern) {
        throw "Ungültiger SRT-Block $number."
    }
    $start = ConvertTo-CueMilliseconds $Matches[1]
    $end = ConvertTo-CueMilliseconds $Matches[2]
    if ($start -lt $previousEnd -or $end -le $start -or $end -gt $durationMs) {
        throw "Block $number überschneidet sich oder liegt außerhalb der Filmdauer."
    }
    if ($lines.Count -gt 4) { throw "Block $number darf höchstens zwei Textzeilen enthalten." }
    foreach ($line in $lines[2..($lines.Count - 1)]) {
        $visible = $line -replace '<[^>]*>|\{\\[^}]*\}|&nbsp;', ''
        if ($visible -notmatch '[\p{L}\p{N}\p{P}\p{S}]' -or $line.Contains('-->')) {
            throw "Block $number enthält eine unsichtbare Textzeile oder einen Zeitmarkenpfeil im Text."
        }
    }
    if ($null -eq $firstStart) { $firstStart = $start }
    $previousEnd = $end
    $expected.Add($lines[1].Replace(',', '.'))
}

$ffmpeg = Join-Path ($env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')) 'ffmpeg.exe'
if (!(Test-Path -LiteralPath $ffmpeg -PathType Leaf)) { throw 'Jellyfins FFmpeg fehlt.' }

# Feed exactly the bytes checked above. A path reopened by FFmpeg could already
# refer to another edit. Drain both streams concurrently to avoid pipe deadlocks.
$process = [Diagnostics.Process]::new()
try {
    $process.StartInfo = [Diagnostics.ProcessStartInfo]@{
        FileName = $ffmpeg
        Arguments = '-nostdin -v error -xerror -copyts -f srt -i pipe:0 -f webvtt pipe:1'
        UseShellExecute = $false
        CreateNoWindow = $true
        RedirectStandardInput = $true
        RedirectStandardOutput = $true
        RedirectStandardError = $true
        StandardOutputEncoding = $utf8
    }
    [void]$process.Start()
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $write = $process.StandardInput.BaseStream.WriteAsync($bytes, 0, $bytes.Length)
        if (!$write.Wait(30000)) { throw 'FFmpeg nimmt keine Untertiteldaten an.' }
        $process.StandardInput.Close()
        if (!$process.WaitForExit(30000)) { throw 'Zeitüberschreitung bei der Untertitelprüfung.' }
        $webvtt = $stdout.GetAwaiter().GetResult()
        $errors = $stderr.GetAwaiter().GetResult()
        if ($process.ExitCode -ne 0 -or $errors.Trim()) { throw "FFmpeg konnte die Untertitel nicht lesen. $errors" }
    } finally {
        if (!$process.HasExited) { $process.Kill($true) }
    }
} finally { $process.Dispose() }

$vttStamp = '(?:[0-9]{2}:)?[0-9]{2}:[0-9]{2}\.[0-9]{3}'
$decoded = [regex]::Matches($webvtt, "(?m)^($vttStamp) --> ($vttStamp)\r?$")
if ($decoded.Count -ne $expected.Count) { throw 'FFmpeg hat nicht alle SRT-Einträge als WebVTT gelesen.' }
for ($i = 0; $i -lt $decoded.Count; $i++) {
    $times = foreach ($group in 1,2) {
        $time = $decoded[$i].Groups[$group].Value
        if ($time.Length -eq 9) { "00:$time" } else { $time }
    }
    if (($times -join ' --> ') -cne $expected[$i]) { throw "FFmpeg hat die Zeitmarken von Block $($i + 1) verändert." }
}

$hash = [Security.Cryptography.SHA256]::Create()
try { $digest = [BitConverter]::ToString($hash.ComputeHash($bytes)).Replace('-', '') }
finally { $hash.Dispose() }
if ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ne $digest) {
    throw 'Die Untertiteldatei wurde während der Prüfung verändert.'
}
[pscustomobject]@{
    CueCount = $blocks.Count
    FirstCue = [TimeSpan]::FromMilliseconds($firstStart).ToString()
    LastCueEnd = [TimeSpan]::FromMilliseconds($previousEnd).ToString()
    Sha256 = $digest
}
