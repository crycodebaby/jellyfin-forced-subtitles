// Deliberately separate from scene-test.mjs. No imports from the media worker.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { matchSpeech, overlap } from './scene-matching.mjs';
import { check, digest, indexById, interval, languageCode, positive, readEvidence, sha256, validHash } from './scene-evidence.mjs';

const rules = Object.freeze({ minCoveragePercent: 80, maxEndpointErrorMs: 250, maxInternalGapMs: 250, minReadingMs: 1000,
    negativeSpeechToleranceMs: 0, assignment: 'maximum-total-speech-overlap', version: 1 });
const length = row => row.end - row.start;
const sum = (items, fn) => items.reduce((total, item) => total + fn(item), 0);
const sorted = items => [...items].sort((a, b) => a.start - b.start || a.id - b.id);
const ids = items => items.map(r => r.id);
const covers = (n, duration) => 100 * n >= rules.minCoveragePercent * duration;
const flowStates = ['hit', 'review', 'miss', 'ambiguous', 'mismatch', 'aborted', 'error', 'missingScene'];
const scorerHash = digest(['scene-v3.mjs', 'scene-evidence.mjs', 'scene-matching.mjs']
    .map(name => sha256(readFileSync(new URL(name, import.meta.url)))));

function lang(value) {
    const code = value?.split('-')[0];
    return ({ fra: 'fr', fre: 'fr', ger: 'de', deu: 'de', eng: 'en' })[code] ?? code;
}
const unknown = code => !code || ['und', 'zxx', 'mul', 'mixed'].includes(lang(code));
const targetMissing = code => !code || lang(code) === 'und';

function readReference(scene) {
    check(positive(scene.durationMs) && scene.durationMs <= 172800000 && validHash(scene.sourceHash));
    check(Number.isSafeInteger(scene.stream) && scene.stream >= 0);
    indexById(scene.windows);
    check(scene.windows.length > 0 && scene.windows.length <= 256);
    let last = 0;
    for (const w of scene.windows) {
        interval(w, scene.durationMs);
        check(w.start >= last && ['required', 'negative', 'uncertain'].includes(w.kind));
        if (w.kind === 'required') {
            check(languageCode(w.language) && !['de', 'und', 'zxx', 'mul'].includes(lang(w.language)));
            if (w.display != null) interval(w.display, scene.durationMs);
        } else if (w.kind === 'negative' && w.category != null) {
            check(['german', 'onScreen', 'noise', 'silence', 'music', 'song', 'intentional'].includes(w.category));
        }
        last = w.end;
    }
    const select = kind => scene.windows.filter(w => w.kind === kind);
    return { required: select('required'), negative: select('negative'), uncertain: select('uncertain'),
        unmarkedMs: scene.durationMs - sum(scene.windows, length) };
}

function attachGroups(groups, required, drafts) {
    check(Array.isArray(groups));
    const refs = indexById(required), cues = indexById(drafts);
    function take(keys, from) {
        check(Array.isArray(keys) && keys.length);
        return sorted(keys.map(key => {
            const item = from.get(key);
            check(from.delete(key));
            return item;
        }));
    }
    const units = groups.map(group => {
        check(group.approved === true);
        const left = take(group.references, refs), right = take(group.cues, cues);
        // Only reviewed 1:n or n:1. Never silently union disconnected items.
        check((left.length === 1) !== (right.length === 1));
        check(left.every(r => lang(r.language) === lang(left[0].language) && right.some(c => overlap(r, c))));
        check(right.every((c, i) => (!i || right[i - 1].end <= c.start) && left.some(r => overlap(r, c))));
        return { left, right, grouped: true };
    });
    const rest = [...refs.values()];
    const matching = matchSpeech(rest, [...cues.values()]);
    for (const r of rest) {
        const c = matching.pairs.get(r);
        units.push({ left: [r], right: c ? [c] : [], ambiguous: matching.ambiguousRefs.has(r) });
    }
    return { units, ambiguousCues: matching.ambiguousCues };
}

function cueProblems(cue) {
    const { trace: t, display } = cue;
    const issues = [];
    if (t.audit === 'hold') issues.push('auditHold');
    if (cue.pending) issues.push('review');
    if (!display) return issues;
    if (t.audit === 'unknown') issues.push('auditMissing');
    if (t.meaning === 'wrong' || t.meaning === 'uncertain') issues.push('meaning');
    if (!t.hasSpeechText || !t.hasTranslationText) issues.push('noLexicalEvidence');
    if (t.conflict || t.timingUnclear || t.speechConfirmed === false || t.mixedAudio || t.musicOnly || t.suspectLoop) {
        issues.push('conflictingEvidence');
    }
    if (t.reason) issues.push('workerWarning');
    if (cue.tooFast) issues.push('readingSpeed');
    if (!targetMissing(t.targetLanguage) && lang(t.targetLanguage) !== 'de') issues.push('wrongTarget');
    const startDelta = display.start - cue.start;
    const endDelta = display.end - cue.end;
    // Allow the existing minimum reading time, never an arbitrarily delayed cue.
    const extra = Math.max(0, rules.minReadingMs - length(cue));
    if (Math.abs(startDelta) > rules.maxEndpointErrorMs || endDelta < -rules.maxEndpointErrorMs ||
        endDelta > Math.max(extra, rules.maxEndpointErrorMs) || !covers(overlap(display, cue), length(cue))) {
        issues.push('displayTiming');
    }
    return issues;
}

// A speech span crossing a negative control is not proof of a separate invented utterance.
function inspectCues(cues, ref, ambiguousCues) {
    const drafts = cues.filter(c => c.display);
    const protectedWindows = ref.negative.filter(w => ['german', 'onScreen'].includes(w.category));
    return cues.map(c => {
        const issues = cueProblems(c);
        const negativeMs = sum(ref.negative, r => overlap(r, c));
        const requiredMs = sum(ref.required, r => overlap(r, c));
        const uncertainMs = sum(ref.uncertain, r => overlap(r, c));
        const unmarkedMs = length(c) - negativeMs - requiredMs - uncertainMs;
        const displayBlockedMs = c.display ? sum(protectedWindows, r => overlap(r, c.display)) : null;
        const source = lang(c.trace.sourceLanguage ?? c.trace.asrLanguage);
        const sourceUnknown = unknown(source);
        let duplicateOf = null;
        if (c.display) {
            if (sourceUnknown) issues.push('unknownLanguage');
            if ([c.trace.asrLanguage, c.trace.otherLanguage].some(hint =>
                !unknown(hint) && !sourceUnknown && lang(hint) !== source)) issues.push('languageConflict');
            if (displayBlockedMs) issues.push('displayIntoDialogue');
            if (ambiguousCues.has(c)) issues.push('ambiguous');
            if (negativeMs > rules.negativeSpeechToleranceMs) {
                issues.push(negativeMs === length(c) ? 'falseAlarm' : 'negativeIntrusion');
            }
            if (uncertainMs || unmarkedMs) issues.push('unverifiedInterval');
            if (drafts.some(other => other !== c && overlap(other, c))) issues.push('speechConflict');
            if (drafts.some(other => other !== c && overlap(other.display, c.display))) issues.push('displayConflict');
            if (drafts[drafts.indexOf(c) - 1]?.display.start > c.display.start) issues.push('displayOrder');
            duplicateOf = drafts.find(other => other !== c && other.start === c.start && other.end === c.end &&
                other.id < c.id && other.translationHash === c.translationHash)?.id ?? null;
            if (duplicateOf != null) issues.push('duplicate');
        }
        return { id: c.id, ...c.trace, negativeMs, requiredMs, uncertainMs, unmarkedMs, duplicateOf,
            sourceUnknown, targetUnknown: targetMissing(c.trace.targetLanguage), displayBlockedMs,
            readingExtensionMs: c.display ? Math.max(0, c.display.end - c.end) : null,
            displayNegativeMs: c.display ? sum(ref.negative, r => overlap(r, c.display)) : null,
            references: [], issues };
    });
}

// A loose union across all proposals is diagnostic only. It must not
// upgrade an unapproved split into a correctly assigned utterance.
function coverage(ref, intervals) {
    let cursor = ref.start, covered = 0, duplicateMs = 0, internalGapMs = 0;
    for (const c of sorted(intervals.filter(c => overlap(c, ref)))) {
        const from = Math.max(ref.start, c.start), to = Math.min(ref.end, c.end);
        if (covered) internalGapMs = Math.max(internalGapMs, from - cursor);
        const unique = Math.max(0, to - Math.max(cursor, from));
        covered += unique;
        duplicateMs += to - from - unique;
        cursor = Math.max(cursor, to);
    }
    return { draftGapMs: length(ref) - covered, duplicateMs, internalGapMs };
}

function measure(unit, rows, cues, required) {
    const { left, right, grouped, ambiguous } = unit;
    const evidence = right.map(c => rows.get(c.id));
    const pending = cues.filter(c => c.pending && left.some(r => overlap(c, r)));
    const issues = new Set(evidence.flatMap(c => c.issues));
    const add = name => issues.add(name);
    if (ambiguous) add('ambiguous');
    if (pending.length) add('review');
    const merge = left.length > 1;
    for (const c of right) {
        const info = rows.get(c.id);
        info.references = ids(left);
        const actual = lang(info.sourceLanguage ?? info.asrLanguage);
        if (!info.sourceUnknown && actual !== lang(left[0].language)) add('wrongLanguage');
        if (required.some(r => !left.includes(r) && overlap(c, r))) add('unapprovedMerge');
        if (required.some(r => !left.includes(r) && overlap(c.display, r))) add('displayIntoSpeech');
        info.assignedMs = sum(left, r => overlap(c, r));
        info.overhangMs = length(c) - info.assignedMs;
        if (!covers(info.assignedMs, length(c))) add('overhang');
    }
    if (right.length && cues.some(c => c.display && !right.includes(c) && left.some(r => overlap(c, r)))) {
        add('competingCue');
    }
    const refMs = sum(left, length), cueMs = sum(right, length);
    const sharedMs = sum(evidence, c => c.assignedMs);
    const boundaries = right.length ? {
        speechStartDeltaMs: right[0].start - left[0].start,
        speechEndDeltaMs: right.at(-1).end - left.at(-1).end,
    } : null;
    const tolerance = rules.maxEndpointErrorMs;
    if (boundaries && Object.values(boundaries).some(n => Math.abs(n) > tolerance)) add('timeOffset');
    const displays = right.map(c => c.display);
    const start = displays[0]?.start, end = displays.at(-1)?.end;
    if (right.length && (Math.abs(start - left[0].start) > tolerance || end < left.at(-1).end - tolerance ||
        end > Math.max(left.at(-1).end + tolerance, right.at(-1).start + rules.minReadingMs))) add('displayTiming');
    // Never let a long neighbouring utterance mask a short lost member.
    const details = left.map(r => {
        const coveredMs = sum(right, c => overlap(c, r));
        if (right.length && !covers(coveredMs, length(r))) add('undercoverage');
        // Compare display against the independent reference directly. Adding
        // two pairwise tolerances would let a short line lose most of its time.
        const assignedGapMs = coverage(r, right).internalGapMs;
        const display = coverage(r, displays);
        const displayedMs = length(r) - display.draftGapMs;
        if (Math.max(assignedGapMs, display.internalGapMs) > rules.maxInternalGapMs) add('internalGap');
        if (right.length && !covers(displayedMs, length(r))) add('displayUndercoverage');
        const timing = right.length ? { ...boundaries,
            displayStartVsSpeechMs: start - r.start, displayEndVsSpeechMs: end - r.end,
            editorialStartDeltaMs: r.display ? start - r.display.start : null,
            editorialEndDeltaMs: r.display ? end - r.display.end : null,
        } : null;
        if (timing && r.display && (Math.abs(timing.editorialStartDeltaMs) > tolerance ||
            Math.abs(timing.editorialEndDeltaMs) > tolerance ||
            !covers(length(r.display) - coverage(r.display, displays).draftGapMs, length(r.display)))) add('editorialTiming');
        return { id: r.id, language: r.language, start: r.start, end: r.end,
            coveredMs, missedMs: length(r) - coveredMs, referenceCoverage: coveredMs / length(r),
            assignedGapMs, displayGapMs: display.internalGapMs,
            displayCoverage: displayedMs / length(r), displayReferenceOpen: !timing || !r.display, timing,
            ...coverage(r, cues.filter(c => c.display)) };
    });
    let outcome = 'hit';
    if (ambiguous) outcome = 'ambiguous';
    else if (!right.length) outcome = pending.length ? 'review' : 'miss';
    else if (pending.length || issues.has('auditHold')) outcome = 'review';
    else if (issues.size) outcome = 'mismatch';
    if (outcome === 'miss') {
        add('noDirectCue');
        for (const c of cues) {
            if (left.some(r => overlap(c, r))) add(c.display ? 'assignedElsewhere' : 'classifiedAs-' + c.status);
        }
    }
    return details.map(detail => ({ ...detail, outcome, cues: ids(right), pending: ids(pending),
        meaningOpen: !right.length || evidence.some(c => c.meaning !== 'correct'),
        issues: [...issues], group: grouped ? { type: merge ? 'merge' : 'split', references: ids(left) } : null,
        referenceMs: refMs, cueMs, sharedMs, overhangMs: cueMs - sharedMs,
        cueCoverage: cueMs ? sharedMs / cueMs : null }));
}

function scoreOne(scene, input, original) {
    const ref = readReference(scene);
    const status = input ? input.status : 'missingScene';
    if (input) {
        check(['complete', 'error', 'aborted'].includes(status));
        check(scene.sourceHash === input.sourceHash && scene.stream === input.stream && scene.durationMs === input.durationMs);
    }
    const header = { id: scene.id, sourceHash: scene.sourceHash, stream: scene.stream, status,
        required: ref.required.length, negativeMs: sum(ref.negative, length),
        uncertainIds: ids(ref.uncertain), unmarkedMs: ref.unmarkedMs };
    if (status !== 'complete') {
        return { ...header, utterances: ref.required.map(r => ({ id: r.id, outcome: status })), cues: [], passed: false };
    }
    const { cues, hashes } = readEvidence(input, original);
    const { units, ambiguousCues } = attachGroups(input.groups ?? [], ref.required, cues.filter(c => c.display));
    const details = inspectCues(cues, ref, ambiguousCues);
    const rows = indexById(details);
    const utterances = units.flatMap(unit => measure(unit, rows, cues, ref.required));
    for (const c of details) {
        if (c.display && !c.references.length) c.issues.push('extra');
    }
    const passed = !ref.unmarkedMs && !ref.uncertain.length &&
        utterances.every(r => r.outcome === 'hit') && details.every(c => !c.issues.length);
    return { ...header, hashes, utterances, cues: details, passed };
}

function readPinned(bytes, expected) {
    check(validHash(expected) && sha256(bytes) === expected);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return JSON.parse(text);
}

// Expected hashes are supplied independently. No media paths or dialogue
// from the private inputs are copied into the report.
export function evaluateV3(referenceBytes, runBytes, inventoryBytes, pins) {
    const { referenceHash, runHash, inventoryHash } = pins;
    const reference = readPinned(referenceBytes, referenceHash);
    const run = readPinned(runBytes, runHash);
    const inventory = readPinned(inventoryBytes, inventoryHash);
    check(reference.schema === 3 && positive(reference.version) && run.schema === 3);
    check(['blind', 'development', 'synthetic'].includes(reference.origin));
    check(run.referenceHash === referenceHash && validHash(run.configurationHash));
    check(['vulkan', 'cuda', 'simulated'].includes(run.asr) && ['local', 'simulated'].includes(run.translation));
    check(inventory.schema === 3 && inventory.referenceHash === referenceHash &&
        inventory.configurationHash === run.configurationHash &&
        inventory.asr === run.asr && inventory.translation === run.translation);
    const originals = indexById(inventory.scenes);
    const refs = indexById(reference.scenes), inputs = indexById(run.scenes);
    check(refs.size > 0 && [...inputs.keys(), ...originals.keys()].every(id => refs.has(id)));
    const scenes = reference.scenes.map(s => scoreOne(s, inputs.get(s.id), originals.get(s.id)));
    const utterances = scenes.flatMap(s => s.utterances), cues = scenes.flatMap(s => s.cues);
    const count = issue => cues.filter(c => c.issues.includes(issue)).length;
    const totals = {
        required: utterances.length,
        outcomes: Object.fromEntries(flowStates.map(name => [name, utterances.filter(r => r.outcome === name).length])),
        uncertain: sum(scenes, s => s.uncertainIds.length), unmarkedMs: sum(scenes, s => s.unmarkedMs),
        negativeMs: sum(scenes, s => s.negativeMs),
        evaluatedNegativeMs: sum(scenes.filter(s => s.status === 'complete'), s => s.negativeMs),
        falseAlarms: count('falseAlarm'), negativeIntrusions: count('negativeIntrusion'),
        draftGapMs: sum(utterances, r => r.draftGapMs ?? 0),
        duplicateMs: sum(utterances, r => r.duplicateMs ?? 0),
        unevaluatedRequiredMs: sum(reference.scenes.filter(s => inputs.get(s.id)?.status !== 'complete'),
            s => sum(s.windows.filter(w => w.kind === 'required'), length)),
        extras: count('extra'), duplicates: count('duplicate'), pending: count('review'), auditHolds: count('auditHold'),
        meaningUnverified: cues.filter(c => c.display && c.meaning === 'unverified').length,
        meaningOpen: utterances.filter(r => r.meaningOpen !== false).length,
        displayReferenceOpen: utterances.filter(r => r.displayReferenceOpen !== false).length,
        unknownSource: cues.filter(c => c.display && c.sourceUnknown).length,
        unknownTarget: cues.filter(c => c.display && c.targetUnknown).length,
        failedScenes: scenes.filter(s => s.status === 'error').length,
        missingScenes: scenes.filter(s => s.status === 'missingScene').length,
        abortedScenes: scenes.filter(s => s.status === 'aborted').length,
    };
    const complete = scenes.every(s => s.status === 'complete');
    const passed = complete && scenes.every(s => s.passed);
    return { scoringVersion: 3, schema: 3, mode: 'technical', semanticApproval: false, rules, rulesHash: digest(rules), scorerHash,
        referenceVersion: reference.version, origin: reference.origin, referenceHash, runHash, inventoryHash,
        configurationHash: run.configurationHash, asr: run.asr, translation: run.translation,
        complete, passed, exitCode: !complete ? 1 : passed ? 0 : 2, totals, scenes };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    try {
        const [ref, data, inventory, refHash, dataHash, inventoryHash] = process.argv.slice(2);
        check(process.argv.length === 8);
        const result = evaluateV3(readFileSync(ref), readFileSync(data), readFileSync(inventory), {
            referenceHash: refHash.toLowerCase(), runHash: dataHash.toLowerCase(), inventoryHash: inventoryHash.toLowerCase(),
        });
        console.log(JSON.stringify(result, null, 2));
        process.exitCode = result.exitCode;
    } catch {
        // Native parser/IO messages may contain private text and file names.
        console.error('Szenenwertung v3 fehlgeschlagen. Aufruf, Eingabedateien, Schema und SHA-256 prüfen.');
        process.exitCode = 1;
    }
}
