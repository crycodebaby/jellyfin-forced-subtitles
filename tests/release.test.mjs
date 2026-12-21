import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
    rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const digest = data => createHash('sha256').update(data).digest('hex').toUpperCase();
const bin = process.env.JFS_FFMPEG_DIR || join(process.env.ProgramFiles || '', 'Jellyfin', 'Server');
const skip = !existsSync(join(bin, 'ffmpeg.exe')) && 'Jellyfin FFmpeg unavailable';

function fixture(t) {
    const dir = mkdtempSync(join(tmpdir(), 'jfs-release-'));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    const root = join(dir, 'Test [ä]');
    mkdirSync(root);
    for (const script of ['Setup.ps1', 'Test-FilmSubtitles.ps1']) {
        copyFileSync(new URL('../' + script, import.meta.url), join(root, script));
    }
    const run = (args, ok = true) => {
        const job = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', ...args], {
            cwd: root, encoding: 'utf8', windowsHide: true, timeout: 30000,
            env: { ...process.env, JFS_FFMPEG_DIR: bin, NO_COLOR: '1' },
        });
        assert.ifError(job.error);
        assert.equal(job.status, ok ? 0 : 1, job.stderr || job.stdout);
        return ok ? job.stdout : job.stderr;
    };
    return { dir, root, run };
}

test('setup verification never writes and offline mode refuses corrupt archives and junctions', t => {
    const { dir, root, run } = fixture(t);
    const original = readdirSync(root);
    const setup = ['-File', 'Setup.ps1'];
    assert.match(run([...setup, '-VerifyOnly'], false), /Whisper-Ordner fehlt/);
    assert.deepEqual(readdirSync(root), original);
    writeFileSync(join(dir, 'whisper-vulkan-x64.zip'), 'corrupt');
    assert.match(run([...setup, '-OfflineFolder', dir], false), /SHA-256/);
    assert.deepEqual(readdirSync(root), original);
    const outside = join(dir, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, join(root, 'models'), 'junction');
    assert.match(run([...setup, '-OfflineFolder', dir], false), /lokale Datei/);
    assert.deepEqual(readdirSync(outside), []);
});

test('synthetic offline staging validates every component before publishing, then verifies on reuse', t => {
    const { dir, root, run } = fixture(t);
    // Substitute tiny inert text fixtures and their digests only in the disposable script.
    // No executable, network request, model download or machine-wide install is needed.
    const source = join(root, 'Setup.ps1');
    const engine = join(dir, 'engine');
    mkdirSync(engine);
    let script = readFileSync(source, 'utf8');
    const files = [...script.matchAll(/^    '([^']+)' = '([A-F0-9]{64})'$/gm)];
    assert.equal(files.length, 15);
    for (const [, name, hash] of files) {
        writeFileSync(join(engine, name), name);
        script = script.replace(hash, digest(name));
    }
    run(['-Command', "[IO.Compression.ZipFile]::CreateFromDirectory((Resolve-Path -LiteralPath '../engine').Path, (Join-Path (Get-Location).Path '../whisper-vulkan-x64.zip'))"]);
    const zip = readFileSync(join(dir, 'whisper-vulkan-x64.zip'));
    script = script.replace(/(\$archiveHash = ')[A-F0-9]{64}/, (_, lead) => lead + digest(zip));
    const model = 'ggml-large-v3-turbo-q5_0.bin';
    for (const [folder, name] of [['models', model], ['samples', 'jfk.wav']]) {
        script = script.replace(new RegExp("(Folder='" + folder + "'; Name=[^;]+; Hash=')[A-F0-9]{64}"),
            (_, lead) => lead + digest(name));
        writeFileSync(join(dir, name), name);
    }
    writeFileSync(source, script);
    const setup = ['-File', 'Setup.ps1', '-OfflineFolder', dir];
    const verify = ['-File', 'Setup.ps1', '-VerifyOnly'];
    const original = readdirSync(root);
    writeFileSync(join(dir, 'jfk.wav'), 'damaged');
    assert.match(run(setup, false), /jfk\.wav/);
    assert.deepEqual(readdirSync(root), original, 'late failure must leave no partial components or staging');
    writeFileSync(join(dir, 'jfk.wav'), 'jfk.wav');
    run(setup);
    assert.match(run(verify), /SHA-256/);
    const cli = join(root, 'tools', 'whisper-vulkan', 'whisper-cli.exe');
    writeFileSync(cli, 'changed');
    assert.match(run(setup, false), /SHA-256/);
    assert.equal(readFileSync(cli, 'utf8'), 'changed');
    writeFileSync(cli, 'whisper-cli.exe');
    writeFileSync(join(root, 'samples', 'jfk.wav'), 'changed');
    assert.match(run(verify, false), /SHA-256/);
});

test('SRT parser rejects invalid data before FFmpeg and identifies the broken cue', t => {
    const { root, run } = fixture(t);
    const first = '1\n00:00:00,000 --> 00:00:01,001\nHallo!';
    const examples = [
        [Buffer.from([0xc3, 0x28]), /UTF-8/],
        [first + '\0', /Steuerzeichen/],
        [first.replace('Hallo!', '<i>\u200b</i>'), /unsichtbare/],
        [first.replace('00:00:01', '00:60:01'), /SRT-Block 1/],
        [first + '\nZwei\nDrei', /zwei Textzeilen/],
        [first + '\n\n2\n00:00:01,000 --> 00:00:02,000\nZu früh', /Block 2/],
        [first + '\n\n3\n00:00:01,001 --> 00:00:02,000\nNummerierung', /SRT-Block 2/],
    ];
    for (const [data, reason] of examples) {
        writeFileSync(join(root, 'Demo.srt'), data);
        assert.match(run(['-File', 'Test-FilmSubtitles.ps1', '-SubtitleFile', 'Demo.srt',
            '-FilmDurationSeconds', '2'], false), reason);
    }
});

test('FFmpeg keeps exact milliseconds, touching cues, UTF-8 BOM, 24–48 h and read-only input', { skip }, t => {
    const { root, run } = fixture(t);
    const file = join(root, 'Film [ü].srt');
    const content = '\uFEFF1\r\n00:00:00,001 --> 00:00:01,001\r\n<i>Grüße!</i>\r\nNoch etwas?\r\n\r\n' +
        '2\r\n00:00:01,001 --> 00:00:02,000\r\nNatürlich.\r\n\r\n' +
        '3\r\n24:00:00,123 --> 48:00:00,000\r\nEnde.\r\n';
    writeFileSync(file, content);
    const result = JSON.parse(run(['-Command',
        "& ./Test-FilmSubtitles.ps1 -SubtitleFile 'Film [ü].srt' -FilmDurationSeconds 172800 | ConvertTo-Json -Compress"]));
    assert.equal(result.CueCount, 3);
    assert.equal(result.LastCueEnd, '2.00:00:00');
    assert.equal(result.Sha256, digest(content));
    assert.equal(readFileSync(file, 'utf8'), content);
    writeFileSync(file, '1\n00:00:00,000 --> 00:00:01,001\nGenau am Ende.');
    run(['-File', 'Test-FilmSubtitles.ps1', '-SubtitleFile', file, '-FilmDurationSeconds', '1.001']);
});
