// Versioned, reference-free refinement of the pinned studio-audio draft.
// Run only on an existing worker result and the same measured activity.
import { studioDraft } from './studio-audio.mjs';
import { meaningWarnings } from './studio-meaning.mjs';
import { check } from './scene-evidence.mjs';

export const dialogVersion = 'dialog-v1';
const german = code => /^(de|deu|ger)(-|$)/i.test(code);
const germanHint = r => r.status === 'german' ||
    [r.language,r.sourceLanguage,r.otherLanguage,r.autoLanguage].some(german);
const voiceCandidate = r => r.status !== 'music' || r.mixedAudio || r.conflict;

function note(row, message) {
    row.reason = row.reason ? row.reason + ' ' + message : message;
}

export function dialogDraft(input, frames, durationMs) {
    const baseline = studioDraft(input,frames,durationMs);
    // Compare with original starts, including an exact tie. Checking against
    // a neighbour's *proposed* start fails if that proposal is later rejected.
    const starts = new Map();
    for (const row of input) {
        if (voiceCandidate(row)) starts.set(row.start,(starts.get(row.start) ?? 0)+1);
    }
    const blocked = baseline.rows.map((r,i) => r.start > input[i].start &&
        (input[i+1]?.start < r.start || starts.has(r.start) || starts.get(input[i].start) > 1));
    let draft = baseline;
    if (blocked.some(Boolean)) {
        const repaired = input.map((row,i) => {
            if (blocked[i]) return {...row,status:'unclear',
                reason:'Vorgeschlagener Beginn kreuzt eine andere Stimme. Originalzeit gegenhören.',
                voice:baseline.rows[i].voice};
            // Rebuilding the SRT must never promote a previously held row.
            if (row.status === 'foreign' && baseline.rows[i].status !== 'foreign') {
                const held = {...baseline.rows[i],start:row.start};
                delete held.detectedStart;
                return held;
            }
            return row;
        });
        draft = studioDraft(repaired,frames,durationMs);
    }

    // Window language is weak evidence. Flag the disagreement; do not treat
    // it as confirmed German dialogue or move the speech boundary.
    let priorEnd = 0, priorGermanEnd = 0;
    const germanRows = input.flatMap((row,i)=>voiceCandidate(row) && germanHint(row) ? [i] : []);
    let next = 0;
    for (const [i,row] of draft.rows.entries()) {
        const raw = input[i];
        check(row.id === raw.id && row.end === raw.end && row.start >= raw.start &&
            (!i || row.start >= draft.rows[i-1].start) &&
            (row.status !== 'foreign' || baseline.rows[i].status === 'foreign'));
        if (row.start === raw.start) delete row.detectedStart;
        if (row.start > raw.start && priorEnd > row.start) {
            note(row,'Eine frühere Stimme reicht bis in den Zeitvorschlag. Zuordnung prüfen.');
        }
        while (next < germanRows.length && germanRows[next] <= i) next++;
        if (row.status === 'foreign' && (priorGermanEnd > raw.start || input[germanRows[next]]?.start < raw.end)) {
            note(row,'Überlagerung mit möglichem deutschem Dialog gegenhören.');
        }
        if (raw.status === 'german' && raw.autoLanguage && !german(raw.autoLanguage)) {
            note(row,'Abweichender Sprachhinweis im Erkennungsfenster. Kurzen Wechsel gegenhören.');
        }
        for (const warning of meaningWarnings(raw)) note(row,warning);
        if (voiceCandidate(raw)) {
            priorEnd = Math.max(priorEnd,raw.end);
            if (germanHint(raw)) priorGermanEnd = Math.max(priorGermanEnd,raw.end);
        }
    }
    return {version:dialogVersion,rows:draft.rows,srt:draft.srt};
}
