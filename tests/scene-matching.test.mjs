import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSpeech } from '../tools/scene-matching.mjs';

const interval = (start, end) => ({ start, end });
const weight = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

function oracle(refs, cues) {
    let best = -1;
    let solutions = [];
    function visit(i, used, pairs, score) {
        if (i === refs.length) {
            if (score > best) { best = score; solutions = []; }
            if (score === best) solutions.push(pairs.slice());
            return;
        }
        visit(i + 1, used, pairs, score);
        for (let j = 0; j < cues.length; j++) {
            const w = weight(refs[i], cues[j]);
            if (!w || used.has(j)) continue;
            used.add(j); pairs.push([i, j]);
            visit(i + 1, used, pairs, score + w);
            pairs.pop(); used.delete(j);
        }
    }
    visit(0, new Set(), [], 0);
    const varied = (size, side) => Array.from({ length: size }, (_, i) => {
        const values = new Set(solutions.map(p => {
            const pair = p.find(x => x[side] === i);
            return pair ? pair[1 - side] : -1;
        }));
        return values.size > 1 ? i : -1;
    }).filter(i => i >= 0);
    return { best, refs: varied(refs.length, 0), cues: varied(cues.length, 1) };
}

function check(refs, cues) {
    const expected = oracle(refs, cues), result = matchSpeech(refs, cues);
    let total = 0;
    const used = new Set();
    for (const [ref, cue] of result.pairs) {
        assert.ok(refs.includes(ref) && cues.includes(cue));
        assert.ok(!used.has(cue)); used.add(cue);
        assert.ok(weight(ref, cue) > 0);
        total += weight(ref, cue);
    }
    assert.equal(total, expected.best);
    assert.deepEqual(refs.map((r, i) => result.ambiguousRefs.has(r) ? i : -1).filter(i => i >= 0), expected.refs);
    assert.deepEqual(cues.map((c, i) => result.ambiguousCues.has(c) ? i : -1).filter(i => i >= 0), expected.cues);
}

test('globale Zuordnung schlägt gierige Auswahl und ist permutationsfest', () => {
    const refs = [interval(0, 10), interval(10, 19)];
    const cues = [interval(0, 19), interval(0, 9)];
    check(refs, cues); check([...refs].reverse(), cues); check(refs, [...cues].reverse());
    assert.equal([...matchSpeech(refs, cues).pairs].reduce((s, [a, b]) => s + weight(a, b), 0), 18);
});

test('Randberührung, unzugeordnete und sehr kurze Intervalle', () => {
    check([interval(0, 1), interval(2, 3), interval(10, 11)], [interval(1, 2), interval(2, 3), interval(20, 21)]);
    check([], [interval(0, 1)]); check([interval(0, 1)], []);
});

test('alle Beteiligten gleichwertiger Optima', () => {
    check([interval(0, 2), interval(0, 2)], [interval(0, 2), interval(0, 2)]);
    check([interval(0, 2), interval(0, 2)], [interval(0, 2)]);
    check([interval(0, 2)], [interval(0, 2), interval(0, 2)]);
});

test('kleine deterministische Fälle gegen vollständige Enumeration', () => {
    const choices = [[0, 1], [1, 2], [0, 2], [1, 3]].map(([a, b]) => interval(a, b));
    for (const a of choices) for (const b of choices) for (const c of choices) for (const d of choices) {
        check([{...a}, {...b}], [{...c}, {...d}]);
    }
});
