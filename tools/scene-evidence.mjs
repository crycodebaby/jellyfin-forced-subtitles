// Offline inputs only. Never resolve a path from a review row or echo its text.
import { createHash } from 'node:crypto';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const digest = value => sha256(JSON.stringify(value));
export const validHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const positive = n => Number.isSafeInteger(n) && n > 0;
export const languageCode = code => typeof code === 'string' && /^[a-z]{2,3}(-[a-z]{2,4})?$/.test(code);

export function check(value) {
    if (!value) throw new Error('Unvollständige oder widersprüchliche Prüfdaten.');
}

export function indexById(items) {
    check(Array.isArray(items));
    const map = new Map();
    for (const item of items) {
        check(positive(item?.id) && !map.has(item.id));
        map.set(item.id, item);
    }
    return map;
}

export function interval(row, durationMs) {
    check(Number.isSafeInteger(row?.start) && row.start >= 0 &&
        positive(row.end) && row.end > row.start && row.end <= durationMs);
    return { start: row.start, end: row.end };
}

function timestamp(value) {
    check(/^\d{2}:[0-5]\d:[0-5]\d,\d{3}$/.test(value));
    const [h, m, s, ms] = value.split(/[:,]/).map(Number);
    return ((h * 60 + m) * 60 + s) * 1000 + ms;
}

const normalize = text => text.trim().replace(/\s+/gu, ' ');

// Estimate visible text only. Keep the original bytes for inventory and draft
// comparison. Unknown named entities alone are not evidence of a word.
const entities = new Map(Object.entries({
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '',
    auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß',
}));
function visibleText(text) {
    const plain = text.replace(/<[^>]*>|\{\\[^}]*\}/gu, '')
        .replace(/&(#x[a-f0-9]+|#[0-9]+|[a-z][a-z0-9]*);/giu, (_, entity) => {
            if (entity[0] !== '#') return entities.get(entity) ?? '�';
            const point = Number(/^#x/i.test(entity) ? '0' + entity.slice(1) : entity.slice(1));
            return point <= 0x10ffff ? String.fromCodePoint(point) : '�';
        }).replace(/\p{Default_Ignorable_Code_Point}/gu, '');
    return normalize(plain).normalize('NFC');
}

// Bind display times to the actual draft, not to an inferred one-second extension.
function readDraft(text, drafts, duration) {
    check(typeof text === 'string');
    const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
    const blocks = clean ? clean.split(/\n[ \t]*\n/) : [];
    check(blocks.length === drafts.length);
    return blocks.map((block, i) => {
        const [number, times, ...lines] = block.split('\n');
        check(number === String(i + 1) && times && lines.length > 0 && lines.length <= 2);
        const parts = times.split(' --> ');
        check(parts.length === 2 && normalize(lines.join(' ')) === normalize(drafts[i].de));
        return interval({ start: timestamp(parts[0]), end: timestamp(parts[1]) }, duration);
    });
}

const fields = {
    asr: ['original', 'language', 'otherLanguage', 'languageProbability', 'wordConfidence',
        'raw', 'activity', 'start', 'end', 'autoLanguage', 'languageRetry', 'timingUnclear', 'musicOnly', 'mixedAudio'],
    translation: ['sourceLanguage', 'de', 'targetLanguage'],
    audit: ['audit', 'meaning'],
    review: ['status', 'reason', 'speechConfirmed', 'conflict', 'suspectLoop'],
};

function flag(value) {
    check(value == null || typeof value === 'boolean');
    return value ?? null;
}

function probability(value) {
    check(value == null || (Number.isFinite(value) && value >= 0 && value <= 1));
    return value ?? null;
}

function activity(value) {
    if (value == null) return null;
    const { frames, speech, music } = value;
    check(positive(frames) && [speech, music].every(n => Number.isSafeInteger(n) && n >= 0 && n <= frames));
    return { frames, speech, music };
}

function holdReason(reason) {
    if (!reason) return null;
    check(typeof reason === 'string');
    if (reason.startsWith('Wenig Text')) return 'sparse';
    if (reason.startsWith('Kein ausreichendes Tonsignal')) return 'inaudible';
    if (reason.startsWith('Kurze Gegenprobe')) return 'unconfirmed';
    if (reason.startsWith('Zeitkonflikt')) return 'overlap';
    if (reason.startsWith('Bedeutungsprüfung')) return 'audit';
    return 'other';
}

// Capture from the complete original review and SRT at acquisition time,
// before any analysis, annotations, grouping or filtering. Keep independently.
export function receipt(scene, rows, srt) {
    indexById(rows);
    check(typeof srt === 'string');
    return { id: scene.id, sourceHash: scene.sourceHash, stream: scene.stream, durationMs: scene.durationMs,
        rowCount: rows.length, reviewHash: digest(rows), srtHash: sha256(srt) };
}

export function readEvidence(scene, original) {
    const { srt, durationMs } = scene;
    const expected = receipt(scene, scene.rows, srt);
    check(original && Object.keys(expected).every(key => expected[key] === original[key]));
    check(scene.rows.length <= 256);
    const notes = indexById(scene.annotations ?? []);
    const rows = scene.rows.map(row => {
        const note = notes.get(row.id);
        if (!note) return row;
        notes.delete(row.id);
        check(Object.keys(note).every(k => k === 'id' ||
            (['raw', 'activity', 'meaning', 'targetLanguage'].includes(k) && !Object.hasOwn(row, k))));
        return { ...row, ...note };
    });
    check(!notes.size);
    const direct = rows.filter(r => r.status === 'foreign');
    const displays = readDraft(srt, direct, durationMs);
    const hashes = { srt: sha256(srt) };
    for (const [stage, keys] of Object.entries(fields)) {
        hashes[stage] = digest(rows.map(r => [r.id, ...keys.map(k => r[k] ?? null)]));
    }
    let next = 0;
    const cues = rows.map(r => {
        check(['foreign', 'unclear', 'overlap', 'german', 'music'].includes(r.status));
        check(typeof r.original === 'string' && typeof r.de === 'string');
        if (r.status === 'foreign') check(r.de.trim() && r.original.trim());
        if (['german', 'music'].includes(r.status)) check(!r.de.trim());
        for (const code of [r.language, r.sourceLanguage, r.targetLanguage, r.otherLanguage, r.autoLanguage]) {
            if (code != null) check(languageCode(code) || code === 'mixed');
        }
        check(r.meaning == null || ['correct', 'wrong', 'uncertain'].includes(r.meaning));
        check(r.audit == null || (typeof r.audit === 'string' && r.audit.length));
        const display = r.status === 'foreign' ? displays[next++] : null;
        const audit = r.audit == null ? 'unknown' : r.audit === 'ok' ? 'ok' : 'hold';
        const translation = visibleText(r.de);
        const readingCharacters = [...translation].length;
        const trace = {
            raw: r.raw == null ? null : interval(r.raw, durationMs),
            speech: interval(r, durationMs), display,
            asrLanguage: r.language ?? null, otherLanguage: r.otherLanguage ?? null,
            initialLanguage: r.autoLanguage ?? null, sourceLanguage: r.sourceLanguage ?? null,
            targetLanguage: r.targetLanguage ?? null, languageProbability: probability(r.languageProbability),
            wordConfidence: probability(r.wordConfidence), activity: activity(r.activity),
            musicOnly: flag(r.musicOnly), mixedAudio: flag(r.mixedAudio),
            retried: flag(r.languageRetry), speechConfirmed: flag(r.speechConfirmed), conflict: flag(r.conflict),
            timingUnclear: flag(r.timingUnclear), suspectLoop: flag(r.suspectLoop),
            audit, meaning: r.meaning ?? 'unverified', status: r.status,
            hasSpeechText: /[\p{L}\p{N}]/u.test(visibleText(r.original)),
            hasTranslationText: /[\p{L}\p{N}]/u.test(translation), readingCharacters, reason: holdReason(r.reason),
        };
        return { id: r.id, ...trace.speech, trace, display, status: r.status, translationHash: sha256(translation),
            pending: ['overlap', 'unclear'].includes(r.status) || audit === 'hold',
            tooFast: !!display && (readingCharacters * 1000 > 20 * (display.end - display.start) || readingCharacters > 84) };
    });
    return { hashes, cues };
}
