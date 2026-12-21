import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
    copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, readFileSync, rmSync,
    statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasCurrentPublication } from '../subtitle-queue.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => readFileSync(file, 'utf8');
const json = (file, value) => writeFileSync(file, JSON.stringify(value));
const approved = '1\n00:00:00,000 --> 00:00:01,000\nGuten Morgen!\n';

// Each adversarial case gets its own queue, film directory and subprocess.
function fixture(t) {
    const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'jfs-safety-'));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    const movies = join(root, 'Filme [Test]');
    const out = join(root, 'runs', 'queue');
    const review = join(out, 'fixture');
    mkdirSync(movies);
    mkdirSync(review, { recursive: true });
    copyFileSync(new URL('../subtitle-queue.mjs', import.meta.url), join(root, 'subtitle-queue.mjs'));
    const film = join(movies, 'Demo.mkv');
    const target = join(movies, 'Demo.de.forced.srt');
    const input = join(root, 'input.json');
    const status = join(root, 'status.json');
    const lock = join(out, 'queue.lock');
    writeFileSync(film, 'synthetic media');
    json(input, [{ path: film }]);
    const { size, mtimeMs } = statSync(film);
    const source = { path: film, size, mtimeMs, durationMs: 2000, audioStreamIndex: 1 };
    const approve = (reviewedIds = [1], changes = {}) => {
        const digest = name => hash(readFileSync(join(review, name)));
        const receipt = { version: 1, reviewedIds, filmSha256: digest('film.json'),
            finalBlockHashes: read(join(review, 'Freigabe.de.forced.srt')).split(/\r?\n[ \t]*\r?\n/).filter(s => s.trim()).map(hash),
            reviewSha256: digest('review.json'), editedSha256: digest('Bearbeitet.de.forced.srt'),
            approvedSha256: digest('Freigabe.de.forced.srt'), ...changes };
        json(join(review, 'Redaktion.json'), receipt);
        return receipt;
    };
    const record = originalSubtitleHash => {
        json(join(review, 'film.json'), { source, originalSubtitleHash });
        approve();
    };
    json(join(review, 'review.json'), [{ start: 0, end: 1000, original: 'Good morning!', de: 'Guten Morgen!', status: 'foreign' }]);
    writeFileSync(join(review, 'Freigabe.de.forced.srt'), approved);
    writeFileSync(join(review, 'Bearbeitet.de.forced.srt'), approved);
    record(null);
    // Replace only the validator in the disposable fixture to force changes at a precise point.
    const validator = script => writeFileSync(join(root, 'Test-FilmSubtitles.ps1'), script);
    validator('exit 0');
    function run(...args) {
        const result = spawnSync(process.execPath, ['subtitle-queue.mjs', ...args], {
            cwd: root, encoding: 'utf8', windowsHide: true, timeout: 15000,
            env: { ...process.env, JFS_PWSH: 'pwsh', JFS_MOVIES: movies, JFS_TEST_SOURCE: film },
        });
        assert.ifError(result.error);
        return result;
    }
    return { root, movies, out, review, film, target, input, status, lock, record, validator, run, approve };
}

test('drive cannot rewrite a live worker’s queue before claiming the lock', t => {
    const { status, lock, movies, run } = fixture(t);
    writeFileSync(lock, String(process.pid));
    writeFileSync(status + '.queue.json', 'preserve');
    const result = run('drive', movies.slice(0, 2), status);
    assert.equal(result.status, 1);
    assert.equal(read(status + '.queue.json'), 'preserve');
    assert.equal(read(lock), String(process.pid));
});

for (const label of ['input', 'film']) {
    test('analyze status cannot clobber ' + label, t => {
        const f = fixture(t);
        const protectedFile = f[label];
        const before = read(protectedFile);
        // Even a rejected request must never contact Ollama during this test.
        writeFileSync(protectedFile + '.stop', '');
        const result = f.run('analyze', f.input, protectedFile);
        assert.equal(read(protectedFile), before);
        assert.equal(result.status, 1);
        assert.equal(existsSync(f.lock), false);
    });
}

test('publication binds individual review to both SRT versions, the film and the timed transcript', t => {
    const { review, run, target, approve } = fixture(t);
    const receipt = join(review, 'Redaktion.json');
    const reject = expected => {
        const result = run('publish', review);
        assert.equal(result.status, 1, result.stdout);
        assert.match(result.stderr, expected);
        assert.equal(existsSync(target), false);
    };
    rmSync(receipt);
    reject(/Prüfung fehlt/);
    for (const change of [{ reviewedIds: 1 }, { version: 2 }, { approvedSha256: null }]) {
        approve([1], change);
        reject(/Prüf/);
    }
    const rows = ['foreign', 'unclear', 'overlap', 'music', 'german'].map((status, i) => ({
        id: 11 + i, status, start: 0, end: 1000, original: 'Stop!', de: i === 0 ? 'Halt!' : '',
    }));
    json(join(review, 'review.json'), rows);
    for (const ids of [[], [11], [11,12], [11,12,13,13], [11,12,13,14], ['11',12,13]]) {
        approve(ids);
        reject(/Einzelprüfung|doppelte/);
    }
    const ids = [13,11,12];
    for (const finalBlockHashes of [null, [], [hash('modified')], [hash(approved), hash(approved)]]) {
        approve(ids, { finalBlockHashes });
        reject(/Einzelprüfung/);
    }
    approve(ids);
    for (const name of ['film.json', 'review.json', 'Freigabe.de.forced.srt', 'Bearbeitet.de.forced.srt']) {
        const path = join(review, name);
        const prior = read(path);
        writeFileSync(path, name.endsWith('.srt') ? approved.replace('Guten Morgen!', 'Nicht anhalten!') :
            name === 'film.json' ? prior.replace('"audioStreamIndex":1', '"audioStreamIndex":2') :
                prior.replace('"start":0', '"start":50'));
        reject(/geändert/);
        writeFileSync(path, prior);
    }
    const corrected = approved.replace('Guten Morgen!', 'Halt!');
    writeFileSync(join(review, 'Bearbeitet.de.forced.srt'), corrected);
    approve(ids);
    reject(/letzten Bearbeitung/);
    writeFileSync(join(review, 'Freigabe.de.forced.srt'), corrected);
    const approval = approve(ids);
    const result = run('publish', review);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(target), corrected);
    assert.equal(JSON.parse(read(join(review,'Freigabe.json'))).receiptSha256, hash(JSON.stringify(approval)));
});

test('malformed rows and missing analysis records cannot bypass editorial review', t => {
    const { review, run, target, approve } = fixture(t);
    const row = { id: 1, status: 'foreign', original: 'Yes', de: 'Ja', start: 0, end: 1000 };
    for (const rows of [[], [row, row], [null], [{ ...row, id: null }], [{ ...row, end: 0 }],
        [{ ...row, status: 'unchecked' }], [{ ...row, original: null }]]) {
        json(join(review, 'review.json'), rows);
        approve(rows.length ? [1] : []);
        assert.equal(run('publish', review).status, 1);
        assert.equal(existsSync(target), false);
    }
    json(join(review, 'review.json'), [row]);
    const metadata = join(review, 'film.json');
    json(metadata, { ...JSON.parse(read(metadata)), model: '' });
    approve();
    assert.equal(run('publish', review).status, 1);
    assert.equal(existsSync(target), false);
});

test('a current completed workflow still requires individual approval and intact machine outputs', t => {
    const { root, review, approve, run, target } = fixture(t);
    const metadata = join(review, 'film.json');
    json(metadata, { ...JSON.parse(read(metadata)), model: 'fixture', backend: 'offline' });
    const transcript = join(review, 'Transkript.txt');
    writeFileSync(transcript, 'Good morning!');
    writeFileSync(join(review, 'Pruefliste.tsv'), 'fixture');
    writeFileSync(join(review, 'Entwurf.de.forced.srt'), approved);
    const completed = spawnSync(process.execPath, ['--input-type=module', '-e',
        "import {markComplete} from './subtitle-queue.mjs';markComplete('runs/queue/fixture',true)"],
        { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 10000 });
    assert.equal(completed.status, 0, completed.stderr);
    approve([]);
    assert.match(run('publish', review).stderr, /Einzelprüfung/);
    approve();
    writeFileSync(transcript, 'Changed transcript');
    assert.match(run('publish', review).stderr, /Prüfdaten/);
    assert.equal(existsSync(target), false);
    writeFileSync(transcript, 'Good morning!');
    const result = run('publish', review);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(target), approved);
});

test('changes during external validation invalidate the approval before publication', t => {
    const { review, validator, run, target } = fixture(t);
    for (const name of ['review.json', 'film.json', 'Redaktion.json', 'Bearbeitet.de.forced.srt', 'Freigabe.de.forced.srt']) {
        const file = join(review, name);
        const prior = read(file);
        validator("[IO.File]::AppendAllText((Join-Path $PSScriptRoot 'runs/queue/fixture/" + name + "'), ' ')");
        const result = run('publish', review);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /während der Freigabe/);
        assert.equal(existsSync(target), false);
        writeFileSync(file, prior);
    }
});

test('a matching sidecar needs a current receipt and a confirmed publication record', t => {
    const { review, run, film, target } = fixture(t);
    const audit = join(review, 'Freigabe.json');
    writeFileSync(target, approved);
    const prior = statSync(target).mtimeMs;
    assert.equal(hasCurrentPublication(review, film), false);
    const retry = run('publish', review);
    assert.equal(retry.status, 0, retry.stderr);
    assert.equal(hasCurrentPublication(review, film), true);
    const confirmation = read(audit);
    assert.equal(JSON.parse(confirmation).confirmedExisting, true);
    assert.equal(Object.hasOwn(JSON.parse(confirmation), 'replacedPrevious'), false);
    assert.equal(run('publish', review).status, 0);
    assert.equal(read(audit), confirmation);
    assert.equal(statSync(target).mtimeMs, prior);
    for (const file of [target, audit, join(review,'Redaktion.json'), join(review,'Bearbeitet.de.forced.srt')]) {
        const original = read(file);
        writeFileSync(file, 'changed');
        assert.equal(hasCurrentPublication(review, film), false);
        writeFileSync(file, original);
    }
    assert.equal(hasCurrentPublication(review, film), true);
    writeFileSync(film, 'different cut');
    assert.equal(hasCurrentPublication(review, film), false);
});

test('publish checks the source again after external validation', t => {
    const { review, validator, run, target, film } = fixture(t);
    validator("[IO.File]::AppendAllText($env:JFS_TEST_SOURCE, ' changed')");
    const result = run('publish', review);
    assert.equal(read(film), 'synthetic media changed');
    assert.equal(existsSync(target), false);
    assert.equal(result.status, 1);
});

test('explicit replacement must not clobber an unrelated backup', t => {
    const { review, record, run, target } = fixture(t);
    const original = 'old subtitles';
    const digest = hash(original);
    writeFileSync(target, original);
    record(digest);
    const backup = join(review, 'Sicherung-' + digest.slice(0, 12) + '.srt');
    writeFileSync(backup, 'unrelated');
    const result = run('publish', review, '--replace');
    assert.equal(read(backup), 'unrelated');
    assert.equal(read(target), original);
    assert.equal(result.status, 1);
});

test('invalid review data cannot be treated as completed analysis', t => {
    const { review, run, target } = fixture(t);
    writeFileSync(join(review, 'review.json'), '[{');
    const result = run('publish', review);
    assert.equal(existsSync(target), false);
    assert.equal(result.status, 1);
});

test('a failed publication releases its lock and preserves the existing source', t => {
    const { film, review, run, lock, target } = fixture(t);
    writeFileSync(film, 'replacement after review');
    const result = run('publish', review);
    assert.equal(result.status, 1);
    assert.equal(existsSync(lock), false);
    assert.equal(existsSync(target), false);
    assert.equal(read(film), 'replacement after review');
});

test('inventory does not leave the selected tree through a directory junction', t => {
    const { movies, root, run, film } = fixture(t);
    const outside = join(root, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'unrelated.mkv'), 'untouched');
    symlinkSync(outside, join(movies, 'junction'), 'junction');
    const result = run('inventory', movies.slice(0, 2));
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).map(item => item.path), [film]);
});

test('ambiguous sidecar names cannot be published', t => {
    const { movies, review, run, target } = fixture(t);
    writeFileSync(join(movies, 'Demo.mp4'), 'another cut');
    assert.equal(run('publish', review).status, 1);
    assert.equal(existsSync(target), false);
});

test('a damaged ledger is detected before writing any subtitle', t => {
    const { out, review, run, target, lock } = fixture(t);
    const ledger = join(out, 'library-ledger.json');
    writeFileSync(ledger, '{"unfinished":');
    assert.equal(run('publish', review).status, 1);
    assert.equal(read(ledger), '{"unfinished":');
    assert.equal(existsSync(target), false);
    assert.equal(existsSync(lock), false);
});

test('matching empty files cannot masquerade as an approved subtitle', t => {
    const { review, run, target, validator } = fixture(t);
    writeFileSync(target, '');
    writeFileSync(join(review, 'Freigabe.de.forced.srt'), '');
    validator('exit 1');
    assert.equal(run('publish', review).status, 1);
    assert.equal(read(target), '');
});

function automatic(t, doctor = '') {
    const f = fixture(t);
    const root = f.root;
    copyFileSync(new URL('../auto.mjs', import.meta.url), join(root, 'auto.mjs'));
    writeFileSync(join(root, 'doctor.mjs'), doctor);
    // Simulate a worker which exits normally but leaves the film unfinished.
    writeFileSync(join(root, 'subtitle-queue.mjs'), `
        import { readFileSync, writeFileSync } from 'node:fs';
        export const isComplete = () => false;
        if (process.argv[2] === 'analyze') {
            writeFileSync('worker.started', 'yes');
            const items = JSON.parse(readFileSync(process.argv[3]));
            for (const item of items) item.phase = 'Wartet';
            writeFileSync(process.argv[4], JSON.stringify({ running: false, stopped: false, items }));
        }
    `);
    const result = () => {
        const run = spawnSync(process.execPath, ['auto.mjs', 'run', f.movies], {
            cwd: root, encoding: 'utf8', windowsHide: true, timeout: 15000,
            env: { ...process.env, JFS_MIN_FREE_GB: '1', JFS_MOVIES: f.movies, JFS_TEST_SOURCE: f.film },
        });
        assert.ifError(run.error);
        assert.equal(run.status, 1, run.stdout);
        const state = JSON.parse(read(join(root, 'runs', 'auto', 'status.json')));
        assert.equal(state.running, false);
        assert.ok(state.error);
        assert.equal(state.completed, 0);
        assert.equal(existsSync(join(root, 'runs', 'auto', 'auto.lock')), false);
        assert.equal(existsSync(f.target), false);
        return state;
    };
    return { ...f, result, workerStarted: () => existsSync(join(root, 'worker.started')) };
}

test('automatic mode cannot report success solely on worker exit code 0', t => {
    const f = automatic(t);
    f.result();
    assert.equal(f.workerStarted(), true);
});

test('automatic mode rechecks the movie after preflight before dispatch', t => {
    const f = automatic(t, "import { appendFileSync } from 'node:fs'; appendFileSync(process.env.JFS_TEST_SOURCE, ' changed');");
    f.result();
    assert.equal(read(f.film), 'synthetic media changed');
    assert.equal(f.workerStarted(), false);
});

test('automatic mode surfaces both films sharing one output path', t => {
    const f = automatic(t);
    writeFileSync(join(f.movies, 'Demo.mp4'), 'another cut');
    const state = f.result();
    assert.equal(f.workerStarted(), false);
    assert.equal(state.failed, 2);
    assert.equal(state.items.every(item => item.phase === 'Prüfung nötig'), true);
});

test('automatic mode cannot silently skip an empty SRT', t => {
    const f = automatic(t);
    writeFileSync(f.target, '');
    const run = spawnSync(process.execPath, ['auto.mjs', 'run', f.movies, '--dry-run'], {
        cwd: f.root, timeout: 15000, windowsHide: true, encoding: 'utf8',
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    const state = JSON.parse(run.stdout);
    assert.equal(state.failed, 1);
    assert.equal(state.skipped, 0);
    assert.equal(read(f.target), '');
    assert.equal(f.workerStarted(), false);
});

test('Windows monitor receipt roundtrips through the publication CLI on isolated media', {
    skip: process.platform !== 'win32',
}, t => {
    const f = fixture(t);
    copyFileSync(new URL('../whisper-library.ps1', import.meta.url), join(f.root, 'whisper-library.ps1'));
    const folder = join(f.out, '0123456789abcdef');
    mkdirSync(folder);
    copyFileSync(join(f.review, 'film.json'), join(folder, 'film.json'));
    const rows = ['foreign', 'unclear', 'overlap', 'music', 'german'].map((status, i) => ({
        id: i + 7, status, start: 0, end: 1000, original: 'Good morning!', de: i === 0 ? 'Guten Morgen!' : '',
    }));
    json(join(folder, 'review.json'), rows);
    writeFileSync(join(folder, 'Entwurf.de.forced.srt'), approved.replace('Guten Morgen!', 'Guten Tag!'));
    json(f.status, {
        root: f.movies, running: false, items: [
            { path: join(f.movies, 'Other.mkv'), phase: 'Keine Vorschläge', percent: 100 },
            { path: f.film, phase: 'Zur Prüfung', percent: 100, folder, drafts: 1, lines: 5, unclear: 2 },
        ],
    });
    writeFileSync(join(f.root, 'check.ps1'), `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
. ./whisper-library.ps1
Show-WhisperLibrary $null -Verify -VerifyStatus (Resolve-Path status.json).Path -VerifyActions {
    $draft.Text = $draft.Text.Replace('Guten Tag!', 'Guten Morgen!')
    $filter.SelectedIndex = 5
    if ($reviewGrid.RowCount -ne 3 -or $publish.Enabled) { throw 'Unreviewed lines must block publication.' }
    for ($i = 0; $i -lt 3; $i++) {
        $reviewGrid.CurrentCell = $reviewGrid.Rows[0].Cells[0]
        Confirm-ReviewRow
    }
    if ($reviewGrid.RowCount) { throw 'Review incomplete.' }
    Write-EditorialApproval
}
`);
    const ui = spawnSync('pwsh', ['-NoProfile', '-STA', '-File', 'check.ps1'], {
        cwd: f.root, timeout: 30000, windowsHide: true, encoding: 'utf8',
        env: { ...process.env, JFS_MOVIES: f.movies, JFS_PREVIEW_PNG: '' },
    });
    assert.ifError(ui.error);
    assert.equal(ui.status, 0, ui.stderr);
    assert.equal(existsSync(f.target), false);
    const result = f.run('publish', folder);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(f.target).replaceAll('\r\n','\n').trim(), approved.trim());
});

test('monitor restores an automatic review only for its own film', t => {
    const f = fixture(t);
    for (const name of ['whisper-library.ps1', 'whisper-monitor.ps1', 'auto.mjs']) {
        copyFileSync(new URL('../' + name, import.meta.url), join(f.root, name));
    }
    const folder = join(f.out, '0123456789abcdef');
    mkdirSync(folder);
    copyFileSync(join(f.review, 'film.json'), join(folder, 'film.json'));
    json(join(folder, 'review.json'), [{ start: 0, end: 1000, original: 'Good morning!', de: 'Guten Morgen!', status: 'foreign' }]);
    writeFileSync(join(folder, 'Entwurf.de.forced.srt'), approved);
    const other = join(f.movies, 'Other.mkv');
    writeFileSync(other, 'different video');
    function verify(path) {
        json(f.status, {
            root: f.movies, running: false, stopped: false, items: [
                { path: other, phase: 'Keine Vorschläge', percent: 100 },
                { path, phase: 'Zur Prüfung', percent: 100, folder, drafts: 1, lines: 1, unclear: 0 },
            ],
        });
        const run = spawnSync('pwsh', ['-NoProfile', '-STA', '-File', 'whisper-monitor.ps1',
            '-LibrarySelfTest', '-InputFile', f.status], {
            cwd: f.root, timeout: 30000, windowsHide: true, encoding: 'utf8',
            env: { ...process.env, JFS_MOVIES: f.movies, JFS_PREVIEW_PNG: '' },
        });
        assert.ifError(run.error);
        return run;
    }
    const valid = verify(f.film);
    assert.equal(valid.status, 0, valid.stderr);
    const mismatch = verify(other);
    assert.equal(mismatch.status, 1, mismatch.stdout);
    assert.match(mismatch.stderr, /fansicht fehlt/);
    assert.equal(existsSync(f.target), false);
    assert.equal(existsSync(join(folder, 'Freigabe.de.forced.srt')), false);
});
