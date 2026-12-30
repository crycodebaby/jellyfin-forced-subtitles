// Timing diagnostic only. Two people may speak at the same time. Each
// reference utterance needs its own proposal, even for identical words.
import { check, interval, positive } from './scene-evidence.mjs';
import { matchSpeech, overlap } from './scene-matching.mjs';

// Only the two speech tests from v3. A matched pair may still be the
// wrong text, the wrong voice, or have an inappropriate display duration.
export const timingLimits = Object.freeze({ minCoveragePercent:80, maxEndpointErrorMs:250 });

export function pairTiming(ref, cue, durationMs) {
    check(positive(durationMs) && durationMs <= 172800000);
    interval(ref, durationMs);
    interval(cue, durationMs);
    const shared = overlap(ref, cue);
    const covers = row => shared * 100 >= timingLimits.minCoveragePercent * (row.end-row.start);
    const startDeltaMs = cue.start-ref.start, endDeltaMs = cue.end-ref.end;
    const boundaries = Math.max(Math.abs(startDeltaMs),Math.abs(endDeltaMs)) <= timingLimits.maxEndpointErrorMs;
    const coversReference = covers(ref), coversProposal = covers(cue);
    return { coversReference, coversProposal, boundaries, aligned:coversReference && coversProposal && boundaries };
}

export function speechAssignment(references, proposals, durationMs) {
    check(positive(durationMs) && durationMs <= 172800000);
    const windows = rows => {
        check(Array.isArray(rows) && rows.length <= 256);
        // Give every occurrence its own identity, even if a fixture reuses an object.
        return Array.from(rows, r => interval(r, durationMs));
    };
    const refs = windows(references), cues = windows(proposals);
    const { pairs, ambiguousRefs, ambiguousCues } = matchSpeech(refs, cues);
    const summary = {
        required: refs.length, proposals: cues.length, unique: 0, missing: 0, ambiguous: ambiguousRefs.size,
        extra: 0, ambiguousProposals: ambiguousCues.size, targetMs: 0, proposalMs: 0,
        assignedMs: 0, unresolvedMs: 0, missedMs: 0, excessMs: 0,
        earlyMs: 0, lateMs: 0, full: 0, partial: 0,
    };
    const assigned = new Set(pairs.values());
    const proposalStates = cues.map(cue => {
        summary.proposalMs += cue.end - cue.start;
        if (ambiguousCues.has(cue)) return 'ambiguous';
        if (assigned.has(cue)) return 'unique';
        summary.extra++;
        return 'extra';
    });
    const links = refs.map(ref => {
        const cue = pairs.get(ref);
        summary.targetMs += ref.end - ref.start;
        if (ambiguousRefs.has(ref)) {
            // Sum across the optimum. Never credit a particular speaker on a tie.
            if (cue) summary.unresolvedMs += overlap(ref, cue);
            return { state: 'ambiguous' };
        }
        if (!cue) {
            summary.missing++;
            return { state: 'missing' };
        }
        const sharedMs = overlap(ref, cue);
        const startDeltaMs = cue.start - ref.start;
        summary.unique++;
        summary.assignedMs += sharedMs;
        summary.earlyMs += Math.max(-startDeltaMs, 0);
        summary.lateMs += Math.max(startDeltaMs, 0);
        summary[sharedMs === ref.end - ref.start ? 'full' : 'partial']++;
        return { state: 'unique', proposal: cues.indexOf(cue), sharedMs, startDeltaMs, endDeltaMs: cue.end - ref.end };
    });
    // Physical shortfall even with the best possible interpretation of ties.
    // These are per-speaker milliseconds, not a union on the film timeline.
    const best = summary.assignedMs + summary.unresolvedMs;
    summary.missedMs = summary.targetMs - best;
    summary.excessMs = summary.proposalMs - best;
    return { summary, links, proposalStates };
}
