import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// These fixtures intentionally have no tools, media, model, or translation service.
function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), 'jfs-benchmark [offline] '));
    t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
    copyFileSync(new URL('../Benchmark.ps1', import.meta.url), join(root, 'Benchmark.ps1'));
    const run = (args, expectError = false) => {
        const command = "$ErrorActionPreference='Stop'; ./Benchmark.ps1 " + args + ' | ConvertTo-Json -Depth 6';
        const result = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command', command],
            { cwd: root, windowsHide: true, encoding: 'utf8', timeout: 30000 });
        assert.ifError(result.error);
        assert.equal(result.status, expectError ? 1 : 0, result.stderr || result.stdout);
        return expectError ? result.stderr : JSON.parse(result.stdout);
    };
    const csv = (name, data) => writeFileSync(join(root, name), 'Clips,Seconds,AudioSeconds,ExactEnglish\n' + data);
    const group = (name, data) => {
        const folder = join(root, 'whisper-' + name);
        mkdirSync(folder);
        writeFileSync(join(folder, 'gruppe.json'), typeof data === 'string' ? data : JSON.stringify(data));
    };
    return { root, run, csv, group };
}

test('benchmark aggregates localized CSV, withholds faster inaccurate batches and never starts a model', t => {
    const { csv, run, root } = fixture(t);
    csv('one.csv', '4,"5,5",44,4\n8,1,88,7\n');
    csv('two.csv', '4,11.0,44,4\n8,1.0,88,8\n');
    const summary = run("-ResultsCsv 'one.csv','two.csv','one.csv'");
    assert.equal(summary.FastestExactBatch, 4);
    assert.equal(summary.Groups[0].Runs, 2);
    assert.equal(summary.Groups[0].MedianRealtime, 6);
    assert.equal(summary.Groups[1].ExactEnglish, 15);
    assert.equal(summary.Groups[1].AllExact, false);
    csv('one.csv', '4,5,44,3\n');
    assert.equal(run("-ResultsCsv 'one.csv'").FastestExactBatch, null);
    csv('one.csv', '4,NaN,44,4\n');
    assert.match(run("-ResultsCsv 'one.csv'", true), /Messwert/);
    assert.deepEqual(readdirSync(root).sort(), ['Benchmark.ps1', 'one.csv', 'two.csv']);
});

test('film throughput uses the ratio of totals and separates failed, legacy and corrupt groups', t => {
    const { group, run } = fixture(t);
    const ok = { planned: [0], completed: [0], gpu: true, exitCode: 0, interrupted: false };
    const sample = { ...ok, preparationMs: 200, inferenceMs: 800, coreDurationMs: 20000 };
    group('first', sample);
    group('second', { ...ok, planned: [20000], completed: [20000],
        preparationMs: 800, inferenceMs: 2200, coreDurationMs: 10000 });
    group('legacy', ok);
    group('failed', { ...sample, interrupted: true });
    group('partial', { ...sample, completed: [] });
    group('damaged', '{');
    group('negative', { ...sample, preparationMs: -1 });
    group('duplicate', { ...sample, planned: [0, 0], completed: [0, 0] });
    const result = run('-FilmFolder .');
    assert.equal(result.MeasuredGroups, 2);
    assert.equal(result.CoreSeconds, 30);
    assert.equal(result.Realtime, 7.5);
    assert.equal(result.PreparationPercent, 25);
    assert.equal(result.IncompleteGroups, 2);
    assert.equal(result.InvalidGroups, 3);
    assert.equal(result.LegacyGroups, 1);
});

test('an interrupted film has no invented throughput', t => {
    const { group, run } = fixture(t);
    group('partial', { planned: [0], completed: [], gpu: true, exitCode: null, interrupted: true });
    const result = run('-FilmFolder .');
    assert.equal(result.IncompleteGroups, 1);
    assert.equal(result.MeasuredGroups, 0);
    assert.equal(result.Realtime, null);
    assert.equal(result.PreparationPercent, null);
});

test('short language probes add time without counting the film twice', t => {
    const { group, run } = fixture(t);
    const base = {planned:[0], completed:[0], gpu:true, exitCode:0, interrupted:false,
        preparationMs:100, inferenceMs:900, coreDurationMs:20000};
    group('normal',base);
    group('probe',{...base, probe:true, coreDurationMs:0});
    group('bad',{...base, probe:true});
    const result = run('-FilmFolder .');
    assert.equal(result.ProbeGroups,1);
    assert.equal(result.InvalidGroups,1);
    assert.equal(result.CoreSeconds,20);
    assert.equal(result.Realtime,10);
});
