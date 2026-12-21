#requires -Version 7.2
[CmdletBinding()]
param([string]$OfflineFolder)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or !$env:PROCESSOR_ARCHITECTURE.Equals('AMD64')) { throw 'Windows x64 erforderlich.' }

function Get-VerifiedFile($Name, $Digest, [scriptblock]$Url) {
    $file = Join-Path $stage $Name
    if ($OfflineFolder) {
        Copy-Item -LiteralPath (Join-Path $OfflineFolder $Name) -Destination $file
    } else {
        $uri = & $Url
        if (!$uri) { throw "Download fehlt: $Name" }
        Invoke-WebRequest -Uri $uri -OutFile $file
    }
    if ((Get-FileHash -LiteralPath $file).Hash -ne $Digest) { throw "SHA-256 stimmt nicht: $Name" }
    return $file
}

# Stage on the same volume so incomplete downloads never replace working files.
$stage = Join-Path $PSScriptRoot ('setup-' + [guid]::NewGuid())
$engine = Join-Path $PSScriptRoot 'tools/whisper-vulkan'
$model = 'ggml-large-v3-turbo-q5_0.bin'
$weights = Join-Path $PSScriptRoot "models/$model"
$expected = '394221709CD5AD1F40C46E6031CA61BCE88931E6E088C188294C6D5A55FFA7E2'
[void][IO.Directory]::CreateDirectory($stage)
try {
    foreach ($dir in 'tools','models','samples') { [void][IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot $dir)) }
    if (!(Test-Path -LiteralPath $engine)) {
        $zip = Get-VerifiedFile 'whisper-vulkan-x64.zip' '5CB0A2545A51BC2A48804164FBEF4D7F1709C5DE4764712C68D9940D1E9823EA' {
            $release = Invoke-RestMethod 'https://api.github.com/repos/SubtitleEdit/support-files/releases/tags/whispercpp-197'
            $asset = @($release.assets | Where-Object { $_.name -match 'vulkan' -and $_.name -match 'x64|amd64' -and $_.name -match '\.zip$' })
            if ($asset.Count -ne 1) { throw 'Vulkan x64 ZIP nicht eindeutig. Offline-Installation siehe README.' }
            $asset[0].browser_download_url
        }
        Expand-Archive -LiteralPath $zip -DestinationPath "$stage/engine"
        [IO.Directory]::Move("$stage/engine", $engine)
    }
    foreach ($name in 'whisper-cli.exe','ggml-vulkan.dll','whisper.dll') {
        if (!(Test-Path -LiteralPath "$engine/$name")) { throw "Unvollständige Installation: $name fehlt." }
    }
    if (!(Test-Path -LiteralPath $weights)) {
        $file = Get-VerifiedFile $model $expected { "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$model" }
        [IO.File]::Move($file, $weights)
    } elseif ((Get-FileHash -LiteralPath $weights).Hash -ne $expected) { throw 'Vorhandenes Modell weicht ab.' }
    $sample = Join-Path $PSScriptRoot 'samples/jfk.wav'
    if (!(Test-Path -LiteralPath $sample)) {
        $wav = Get-VerifiedFile 'jfk.wav' '59DFB9A4ACB36FE2A2AFFC14BACBEE2920FF435CB13CC314A08C13F66BA7860E' {
            'https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/samples/jfk.wav'
        }
        [IO.File]::Move($wav, $sample)
    }
} finally {
    if ((Split-Path $stage) -eq $PSScriptRoot -and (Split-Path $stage -Leaf) -match '^setup-[a-f0-9-]{36}$') {
        Remove-Item -LiteralPath $stage -Recurse -Force
    }
}
$bin = $env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')
foreach ($tool in 'ffmpeg.exe','ffprobe.exe') {
    if (!(Test-Path -LiteralPath "$bin/$tool")) { Write-Warning "$tool fehlt. JFS_FFMPEG_DIR setzen." }
}
foreach ($tool in 'node.exe','ollama.exe') {
    if (!(Get-Command $tool -ErrorAction SilentlyContinue)) { Write-Warning "$tool fehlt. Siehe README.md." }
}
Write-Host 'Whisper-Dateien bereit. Ollama-Modell und Filmordner gemäß README.md einrichten.'
