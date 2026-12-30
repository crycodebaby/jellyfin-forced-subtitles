import assert from 'node:assert/strict';
import test from 'node:test';
import { speechAssignment } from '../tools/studio-assignment.mjs';

// Enumerate every partial bijection by occurrence, independent of object identity.
// Count shared integer milliseconds directly for these tiny synthetic intervals.
function optima(refs, cues) {
    const shared = refs.map(ref => cues.map(cue => {
        let ms = 0;
        for (let t = ref.start; t < ref.end; ++t) if (cue.start <= t && t < cue.end) ++ms;
        return ms;
    }));
    let best = -1;
    const winners = [];
    function visit(path, score) {
        const i = path.length;
        if (i === refs.length) {
            if (score > best) { best = score; winners.length = 0; }
            if (score === best) winners.push(path);
            return;
        }
        visit([...path, -1], score);
        shared[i].forEach((ms, j) => {
            if (ms && !path.includes(j)) visit([...path, j], score + ms);
        });
    }
    visit([], 0);
    return { best, winners, shared };
}

function compare(refs, cues) {
    const { best, winners, shared } = optima(refs, cues);
    const links = refs.map((ref, i) => {
        const j = winners[0][i];
        if (winners.some(path => path[i] !== j)) return { state: 'ambiguous' };
        if (j < 0) return { state: 'missing' };
        return { state: 'unique', proposal: j, sharedMs: shared[i][j],
            startDeltaMs: cues[j].start - ref.start, endDeltaMs: cues[j].end - ref.end };
    });
    const owners = cues.map((_, j) => new Set(winners.map(path => path.indexOf(j))));
    const sum = (items, value) => items.reduce((total, item) => total + value(item), 0);
    const duration = row => row.end - row.start;
    const unique = links.filter(link => link.state === 'unique');
    const full = unique.filter(link => link.startDeltaMs <= 0 && link.endDeltaMs >= 0).length;
    const assignedMs = sum(unique, link => link.sharedMs);
    const targetMs = sum(refs, duration), proposalMs = sum(cues, duration);
    const summary = {
        required: refs.length, proposals: cues.length, unique: unique.length,
        missing: links.filter(link => link.state === 'missing').length,
        ambiguous: links.filter(link => link.state === 'ambiguous').length,
        extra: owners.filter(set => set.size === 1 && set.has(-1)).length,
        ambiguousProposals: owners.filter(set => set.size > 1).length,
        targetMs, proposalMs, assignedMs, unresolvedMs: best - assignedMs,
        missedMs: targetMs - best, excessMs: proposalMs - best,
        earlyMs: sum(unique, link => link.startDeltaMs < 0 ? -link.startDeltaMs : 0),
        lateMs: sum(unique, link => link.startDeltaMs > 0 ? link.startDeltaMs : 0),
        full, partial: unique.length - full,
    };
    const proposalStates = owners.map(set => set.size > 1 ? 'ambiguous' : set.has(-1) ? 'extra' : 'unique');
    assert.deepEqual(speechAssignment(refs, cues, 10), { summary, links, proposalStates }, JSON.stringify({ refs, cues }));
}

const window = (start, end) => Object.freeze({ start, end });

test('speech assignment keeps tied single and double matches unresolved beside a unique voice', () => {
    const refs = [window(0, 2), window(1, 2), window(4, 7)];
    const cues = [window(0, 2), window(0, 1), window(3, 8)];
    assert.equal(new Set(optima(refs, cues).winners.map(path => path.filter(j => j >= 0).length)).size, 2);
    compare(refs, cues);
    compare(cues, refs);
});

test('speech assignment distinguishes overlapping voices and repeated occurrences', () => {
    const same = window(1, 6);
    compare([same, same, window(4, 9)], [same, same, window(3, 10)]);
    compare([same, same, same], [same, window(3, 5)]);
    compare([window(0, 6), window(2, 8), window(4, 10)], [window(3, 6), window(0, 4), window(6, 9)]);
});

test('speech assignment matches exhaustive optima on all ordered lists of up to two intervals on three ticks', { timeout: 5000 }, () => {
    const ticks = [window(0, 1), window(0, 2), window(0, 3), window(1, 2), window(1, 3), window(2, 3)];
    const lists = [[], ...ticks.map(a => [a]), ...ticks.flatMap(a => ticks.map(b => [a, b]))];
    for (const refs of lists) for (const cues of lists) compare(refs, cues);
});
