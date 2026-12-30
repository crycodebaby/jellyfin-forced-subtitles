export const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

// Hungarian assignment on integer milliseconds. Zero-weight edges fill the
// square matrix but never count as a match. Bound the work per short scene.
export function matchSpeech(refs, cues) {
    const n = Math.max(refs.length, cues.length);
    if (n > 256) throw new Error('Zu viele Einträge für eine einzelne Prüfszene.');
    const cost = (i, j) => i <= refs.length && j <= cues.length ? -overlap(refs[i - 1], cues[j - 1]) : 0;
    const zeros = () => Array(n + 1).fill(0);
    const u = zeros(), v = zeros(), owner = zeros(), prev = zeros();
    for (let i = 1; i <= n; i++) {
        owner[0] = i;
        const slack = Array(n + 1).fill(Infinity), used = zeros();
        let j = 0;
        do {
            used[j] = true;
            const row = owner[j];
            let delta = Infinity, next = 0;
            for (let k = 1; k <= n; k++) {
                if (used[k]) continue;
                const reduced = cost(row, k) - u[row] - v[k];
                if (reduced < slack[k]) {
                    slack[k] = reduced;
                    prev[k] = j;
                }
                if (slack[k] < delta) {
                    delta = slack[k];
                    next = k;
                }
            }
            for (let k = 0; k <= n; k++) {
                if (used[k]) {
                    u[owner[k]] += delta;
                    v[k] -= delta;
                } else slack[k] -= delta;
            }
            j = next;
        } while (owner[j]);
        do {
            owner[j] = owner[prev[j]];
            j = prev[j];
        } while (j);
    }

    // Alternative optima are alternating cycles of tight edges. Swapping
    // dummy edges alone doesn't make a real utterance ambiguous.
    const tight = (j, k) => cost(owner[j], k) === u[owner[j]] + v[k];
    const reach = Array.from({ length: n + 1 }, () => new Uint8Array(n + 1));
    for (let j = 1; j <= n; j++) {
        for (let k = 1; k <= n; k++) reach[j][k] = Number(tight(j, k));
    }
    for (let via = 1; via <= n; via++) {
        for (let j = 1; j <= n; j++) {
            if (!reach[j][via]) continue;
            for (let k = 1; k <= n; k++) reach[j][k] |= reach[via][k];
        }
    }
    const pairs = new Map(), ambiguousRefs = new Set(), ambiguousCues = new Set();
    for (let j = 1; j <= n; j++) {
        const i = owner[j];
        if (cost(i, j) < 0) pairs.set(refs[i - 1], cues[j - 1]);
        for (let k = 1; k <= n; k++) {
            if (j === k || !tight(j, k) || !reach[k][j]) continue;
            for (const column of [j, k]) {
                if (cost(i, column) >= 0) continue;
                ambiguousRefs.add(refs[i - 1]);
                ambiguousCues.add(cues[column - 1]);
            }
        }
    }
    return { pairs, ambiguousRefs, ambiguousCues };
}
