// Second pass on completed worker output. No reference labels, evaluation
// scores, seed, title, scene number or translation service enter this module.
import { languageConcerns } from './studio-language.mjs';
import { makeDraft } from '../subtitle-queue.mjs';

const intersects = (a, b) => a.start < b.end && b.start < a.end;
const probability = n => Number.isFinite(n) && n >= 0 && n <= 1;
const hop = 480;

// A timing suggestion needs sustained local contrast, not just a voice
// somewhere in a long interval. Abstain on weak speech or an unstable floor.
function onset(row, frames, first) {
    if (!row.speechConfirmed || !(row.wordConfidence >= 0.7) || !first ||
        first.start - row.start < 4 * hop || !frames.every(f => Array.isArray(f.levels))) return null;
    const levels = frames.flatMap(f => f.levels.map((rms, i) => ({ ms:f.start + i * 20, rms })))
        .filter(l => l.ms >= row.start && l.ms + 20 <= row.end);
    const floor = levels.filter(l => l.ms < first.start - hop).map(l => l.rms).sort((a,b) => a-b);
    if (floor.length < 50 || levels.some(l => !probability(l.rms))) return null;
    const median = Math.max(0.0001, floor[Math.floor(floor.length / 2)]);
    if (floor[Math.floor(floor.length * 0.95)] > median * 2) return null;
    const strong = l => l.rms > median * 3;
    // Search near the supported interval, not at the first loud sound
    // anywhere in the clip. Require energy in two separated time windows.
    const step = levels.find((l,i) => Math.abs(l.ms - first.start) <= 2 * hop && strong(l) &&
        levels.slice(i,i+5).filter(strong).length >= 3 && levels.slice(i+10,i+30).filter(strong).length >= 5);
    if (!step || step.ms + 1000 > row.end) return null;
    if (!frames.some(f => f.speech >= 0.75 && f.start < step.ms + 2 * hop && f.end > step.ms)) return null;
    return step.ms;
}

export function guardProposal(row, evidence = {}) {
    if (row.status !== 'foreign') return { ...row };
    const reasons = languageConcerns(row);
    const frames = evidence?.frames?.filter(f => intersects(f, row)) ?? [];
    const valid = frames.length && frames.every((f, i) => Number.isSafeInteger(f.start) &&
        Number.isSafeInteger(f.end) && f.end > f.start && f.end - f.start <= 2 * hop &&
        (!i || frames[i - 1].end === f.start) && probability(f.speech) && probability(f.music));
    const supported = valid ? frames.filter(f => f.speech >= 0.42) : [];
    const first = supported[0], last = supported.at(-1);
    const voice = { cells: frames.length, supported: supported.length, first: first?.start ?? null,
        last: last?.end ?? null, complete: !!valid && frames[0].start <= row.start && frames.at(-1).end >= row.end };
    if (!voice.complete) reasons.push('Tonprüfung unvollständig. Stelle gegenhören.');
    if (!first) reasons.push('Kein eindeutiger Sprachhinweis im Zeitfenster.');
    // YAMNet windows overlap. A centre is not an utterance boundary. Keep
    // suspicious times as evidence, never rewrite them from a class score.
    if (first && first.start - row.start >= 4 * hop) {
        voice.onsetMs = voice.complete ? onset(row, frames, first) : null;
        if (voice.onsetMs == null) reasons.push('Sprache setzt deutlich später ein. Beginn prüfen.');
    }
    if (last && row.end - last.end > 4 * hop) reasons.push('Sprache endet deutlich früher. Ende prüfen.');
    const from = voice.onsetMs ?? row.start;
    voice.supportedMs = supported.reduce((total, f) =>
        total + Math.max(0, Math.min(row.end, f.end) - Math.max(from, f.start)), 0);
    if (first && voice.supportedMs * 2 < row.end - from) {
        reasons.push('Sprachhinweis deckt weniger als die Hälfte der vorgeschlagenen Zeit ab.');
    }
    if (supported.some((f, i) => i && f.start - supported[i - 1].end > 4 * hop)) {
        reasons.push('Lange Unterbrechung innerhalb der Zeile. Teilung prüfen.');
    }
    if (row.musicOnly || row.mixedAudio || row.singing || row.song || row.suspectLoop ||
        row.conflict || row.timingUnclear || row.speechConfirmed === false ||
        (frames.length && frames.every(f => f.music >= 0.65 && f.speech < 0.6))) {
        reasons.push('Widersprüchliche Hinweise auf Dialog, Gesang oder Zeitgrenzen.');
    }
    if (evidence?.germanOverlap) reasons.push('Zeitgleich mit deutschem Dialog. Sprachwechsel prüfen.');
    if (row.reason) reasons.push(row.reason);
    if (!reasons.length && voice.onsetMs != null) {
        return { ...row, voice, detectedStart:row.start, start:voice.onsetMs,
            reason:'Beginn nach Pegelanstieg vorgeschlagen. Original und neuen Einsatz gegenhören.' };
    }
    if (!reasons.length) return { ...row, voice };
    return { ...row, voice, status: 'unclear', reason: [...new Set(reasons)].join(' ') };
}

export function displayLimit(rows, index, durationMs) {
    const row = rows[index];
    let limit = durationMs;
    for (let j = index + 1; j < rows.length; j++) {
        const next = rows[j];
        if (next.start >= row.start + 1000) break;
        if (next.end > row.end && next.status !== 'music') {
            limit = Math.min(limit, next.start);
            break;
        }
    }
    return Math.max(row.end, Math.min(row.start + 1000, limit));
}

export function studioDraft(input, frames, durationMs) {
    const german = input.filter(r => r.status === 'german' ||
        (['unclear','overlap'].includes(r.status) && [r.language,r.sourceLanguage,r.otherLanguage]
            .some(code => /^(de|deu|ger|mixed|mul|und)(-|$)/i.test(code))));
    let head = 0, de = 0;
    const review = input.map((row, i) => {
        if (row.start < 0 || !Number.isSafeInteger(row.start) || !Number.isSafeInteger(row.end) ||
            row.end <= row.start || row.end > durationMs || (i && row.start < input[i-1].start)) {
            throw new Error('Unplausible Sprechzeiten.');
        }
        while (frames[head]?.end <= row.start) head++;
        while (german[de]?.end <= row.start) de++;
        let tail = head;
        while (frames[tail]?.start < row.end) tail++;
        return guardProposal(row, { frames: frames.slice(head, tail),
            germanOverlap: !!german[de] && intersects(german[de], row) });
    });
    // Ordering and previous holds remain binding. Do not repair one false
    // start by jumping across a second voice.
    for (const [i, row] of review.entries()) {
        if (row.detectedStart != null && review[i+1]?.start < row.start) {
            row.start = row.detectedStart;
            row.status = 'unclear';
            row.reason = 'Weiterer Einsatz vor dem vorgeschlagenen Beginn. Stimmen prüfen.';
        }
    }
    const blocks = makeDraft(review, durationMs);
    let at = 0;
    for (const [i, row] of review.entries()) {
        if (row.status !== 'foreign') continue;
        const end = displayLimit(review, i, durationMs);
        const stamp = new Date(end).toISOString().slice(13, 23).replace('.', ',');
        const hours = String(Math.floor(end / 3600000)).padStart(2, '0');
        blocks[at] = blocks[at].replace(/--> \d\d:\d\d:\d\d,\d\d\d/, '--> ' + hours + stamp);
        if (row.de.length * 1000 > 20 * (end - row.start)) row.reason ||= 'Lesezeit vor dem Sprachwechsel prüfen.';
        at++;
    }
    return { rows: review, srt: blocks.length ? blocks.join('\r\n\r\n') + '\r\n' : '' };
}
