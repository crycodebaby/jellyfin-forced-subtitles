#requires -Version 7.2
[CmdletBinding(DefaultParameterSetName='Install')]
param(
    [Parameter(ParameterSetName='Install')][ValidateNotNullOrEmpty()][string]$OfflineFolder,
    [Parameter(ParameterSetName='Check', Mandatory)][switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64') {
    throw 'PowerShell für Windows x64 erforderlich.'
}

# These hashes come from the verified release archive. Check existing files as
# well as fresh extractions, including the CPU backends loaded at runtime.
$engineFiles = [ordered]@{
    'ggml-base.dll' = '93BA2759472638D800E8611D15BEE2F24EB89F51B0298E18C108818797F92082'
    'ggml-cpu-alderlake.dll' = 'C8247D5017D5EB6E225EFC8A0173DF2A6A6AB356415827C824C8EADF490A1459'
    'ggml-cpu-cannonlake.dll' = 'CF25EB5E29C794C45F0BB0AA6775DD85673427E09EA243F05EBDD7E561C89E7F'
    'ggml-cpu-cascadelake.dll' = '9DC23C57E30EE991056064574E14CB0A0D7F7F7FDF55C6AE9433D0F2EB1532A9'
    'ggml-cpu-haswell.dll' = '09A6B19C869B5044EC6C072DD8A2041E9176F4F2FD24D3BE62B6073887C25088'
    'ggml-cpu-icelake.dll' = '5CD04398DE985EF810459C54ED7E680B8605F454D33C191C3BF861C899741952'
    'ggml-cpu-sandybridge.dll' = 'B389031F9C2209E94E5A3B13D0A98ECB945FDA27D0A0D28D1EA02E8C664BAB7C'
    'ggml-cpu-skylakex.dll' = '299B11142483604B0BEB50C87D13A6B8A7B9A0E84CF82C432D69007917108119'
    'ggml-cpu-sse42.dll' = '91D54AAB3FD3109D37E8E0E40B434D52BA215EC9F79D1AC5F6D9781447DF89DE'
    'ggml-cpu-x64.dll' = '5A187F829C9EAC36CEB3DCB4D09D16C63D340F09F08F2A67704D6DFFA8E397D9'
    'ggml-silero-v6.2.0.bin' = '2AA269B785EEB53A82983A20501DDF7C1D9C48E33AB63A41391AC6C9F7FB6987'
    'ggml-vulkan.dll' = '19694E7B2C7643E423CC2957AC09D175E2AFB30859112B3D518486CC25DCE4C9'
    'ggml.dll' = 'C09F6207C9E2F7FCCE1A36C4EE17F583966B22A6E3827C3495109E3E9943A7E6'
    'whisper-cli.exe' = '59824F37B87224DDF1075A1A54664614881C6D4C5E58762FB264F3BE5D46D266'
    'whisper.dll' = '6076DA4E385C8F7154E9B872ACFC1D8D90A3C7E126305F911EB9829D9EFEE818'
}
$archiveName = 'whisper-vulkan-x64.zip'
$archiveHash = '5CB0A2545A51BC2A48804164FBEF4D7F1709C5DE4764712C68D9940D1E9823EA'
$archiveUri = 'https://github.com/SubtitleEdit/support-files/releases/download/whispercpp-197/whisper-vulkan-x64.zip'
$model = 'ggml-large-v3-turbo-q5_0.bin'
$assets = @(
    @{ Folder='models'; Name=$model; Hash='394221709CD5AD1F40C46E6031CA61BCE88931E6E088C188294C6D5A55FFA7E2'
       Url="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$model" }
    @{ Folder='samples'; Name='jfk.wav'; Hash='59DFB9A4ACB36FE2A2AFFC14BACBEE2920FF435CB13CC314A08C13F66BA7860E'
       Url='https://raw.githubusercontent.com/ggml-org/whisper.cpp/master/samples/jfk.wav' }
)

function Assert-LocalEntry([string]$Path, [bool]$Directory) {
    $entry = Get-Item -LiteralPath $Path -Force
    if ($entry.PSIsContainer -ne $Directory -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Reguläre lokale Datei bzw. Ordner ohne Verknüpfung erwartet: $Path"
    }
}

function Assert-FileDigest([string]$Path, [string]$Digest) {
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Datei fehlt: $Path" }
    Assert-LocalEntry $Path $false
    if ((Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash -ne $Digest) {
        throw "SHA-256 stimmt nicht: $Path. Original sichern und die abweichende Komponente separat prüfen."
    }
}

function Assert-WhisperEngine([string]$Folder) {
    Assert-LocalEntry $Folder $true
    foreach ($name in $engineFiles.Keys) {
        Assert-FileDigest (Join-Path $Folder $name) $engineFiles[$name]
    }
    foreach ($entry in Get-ChildItem -LiteralPath $Folder -Force -File) {
        if ($entry.Extension -in '.dll','.exe' -and !$engineFiles.Contains($entry.Name)) {
            throw "Unbekannte Programmdatei im Whisper-Ordner: $($entry.Name)"
        }
    }
}

function Get-VerifiedFile([string]$Name, [string]$Digest, [string]$Url) {
    $file = Join-Path $stage $Name
    if ($OfflineFolder) {
        $origin = Join-Path $OfflineFolder $Name
        Assert-LocalEntry $origin $false
        [IO.File]::Copy($origin, $file)
    } else {
        Write-Host "Lade $Name …"
        $partial = Join-Path $stage ("web-" + $Name)
        try {
            Invoke-WebRequest -Uri $Url -OutFile $partial -MaximumRetryCount 2 -RetryIntervalSec 3 -TimeoutSec 1800
        } catch {
            # Use Node's TLS client with normal certificate and digest checks.
            if (!(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue)) { throw }
            Write-Warning "PowerShell-Download fehlgeschlagen. Zweiter Versuch mit Node.js für $Name."
            $partial = Join-Path $stage ("node-" + $Name)
            @'
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
const [url, destination] = process.argv.slice(2);
const response = await fetch(url, { signal: AbortSignal.timeout(1800000) });
if (!response.ok || !response.url.startsWith('https://')) throw Error('Download failed: HTTP ' + response.status);
await pipeline(response.body, createWriteStream(destination, { flags: 'wx' }));
'@ | & node.exe --input-type=module - $Url $partial
            if ($LASTEXITCODE) { throw "Download von $Name fehlgeschlagen. Siehe Offline-Installation in README.md." }
        }
        [IO.File]::Move($partial, $file)
    }
    Assert-FileDigest $file $Digest
    return $file
}

# Preflight the entire destination before downloading or changing anything.
$engine = Join-Path $PSScriptRoot 'tools/whisper-vulkan'
foreach ($name in 'tools','models','samples') {
    $dir = Join-Path $PSScriptRoot $name
    if (Test-Path -LiteralPath $dir) { Assert-LocalEntry $dir $true }
}
$needEngine = !(Test-Path -LiteralPath $engine)
if (!$needEngine) { Assert-WhisperEngine $engine }
elseif ($VerifyOnly) { throw "Whisper-Ordner fehlt: $engine" }
$missing = @(
    foreach ($asset in $assets) {
        $dest = Join-Path $PSScriptRoot $asset.Folder $asset.Name
        if ($VerifyOnly -or (Test-Path -LiteralPath $dest)) { Assert-FileDigest $dest $asset.Hash }
        else { $asset }
    }
)

if ($VerifyOnly) {
    Write-Host 'Whisper, Modell und Sprachprobe stimmen mit den erwarteten SHA-256-Prüfsummen überein.'
    return
}

if ($needEngine -or $missing.Count) {
    if ($OfflineFolder) {
        $OfflineFolder = (Get-Item -LiteralPath $OfflineFolder -Force).FullName
        Assert-LocalEntry $OfflineFolder $true
    }
    $stage = Join-Path $PSScriptRoot ('setup-' + [guid]::NewGuid())
    [void][IO.Directory]::CreateDirectory($stage)
    try {
        # Stage all missing components on the same volume. Only publish verified,
        # complete components via no-overwrite moves, so interrupted runs can resume.
        if ($needEngine) {
            $zip = Get-VerifiedFile $archiveName $archiveHash $archiveUri
            $extracted = Join-Path $stage 'engine'
            [IO.Compression.ZipFile]::ExtractToDirectory($zip, $extracted)
            Assert-WhisperEngine $extracted
        }
        foreach ($asset in $missing) {
            $null = Get-VerifiedFile $asset.Name $asset.Hash $asset.Url
        }
        foreach ($name in 'tools','models','samples') {
            $dir = Join-Path $PSScriptRoot $name
            [void][IO.Directory]::CreateDirectory($dir)
            Assert-LocalEntry $dir $true
        }
        if ($needEngine) { [IO.Directory]::Move($extracted, $engine) }
        foreach ($asset in $missing) {
            [IO.File]::Move((Join-Path $stage $asset.Name), (Join-Path $PSScriptRoot $asset.Folder $asset.Name))
        }
    } finally {
        if ([IO.Path]::GetDirectoryName($stage) -eq $PSScriptRoot -and
            [IO.Path]::GetFileName($stage) -match '^setup-[a-f0-9-]{36}$') {
            Remove-Item -LiteralPath $stage -Recurse -Force
        }
    }
}

$bin = $env:JFS_FFMPEG_DIR ?? (Join-Path $env:ProgramFiles 'Jellyfin/Server')
foreach ($tool in 'ffmpeg.exe','ffprobe.exe') {
    if (!(Test-Path -LiteralPath "$bin/$tool" -PathType Leaf)) { Write-Warning "$tool fehlt. JFS_FFMPEG_DIR setzen." }
}
foreach ($tool in 'node.exe','ollama.exe') {
    if (!(Get-Command $tool -CommandType Application -ErrorAction SilentlyContinue)) { Write-Warning "$tool fehlt. Siehe README.md." }
}
Write-Host 'Whisper-Dateien bereit. Ollama-Modell und Filmordner gemäß README.md einrichten.'
