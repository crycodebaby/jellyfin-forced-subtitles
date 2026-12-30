import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleReview, confirmSpeech, makeDraft } from '../subtitle-queue.mjs';

// Synthetic recognition and translation rows exercise the worker rules without media.
function proposal(start, end, original = 'Wait!', de = 'Warte mal!', language = 'en') {
    return assembleReview({ start, end, original, language, wordConfidence: 0.9 },
        { status: 'foreign', sourceLanguage: language, de });
}

test('the sparse-text hold uses cue length and starts strictly above 12000 ms', () => {
    // Characterize this one rule. A foreign status here does not establish speech.
    for (const original of ['.', 'Wait!']) {
        for (const duration of [11999, 12000, 12001]) {
            const row = proposal(18000, 18000 + duration, original);
            assert.equal(row.status, duration === 12001 ? 'unclear' : 'foreign');
            if (duration === 12001) assert.match(row.reason, /Wenig Text/);
        }
    }
});

test('short words including single non-Latin letters can survive a supporting probe', () => {
    for (const [language, original, de] of [['es', 'Sí', 'Ja'], ['ru', 'Нет', 'Nein'], ['zh', '走', 'Geh']]) {
        const row = proposal(19850, 20150, original, de, language);
        assert.equal(row.status, 'foreign');
        const probe = { start: 19800, end: 20200, language, original, languageProbability: 0.9, wordConfidence: 0.9 };
        assert.equal(confirmSpeech(row, [probe]), true);
        assert.equal(confirmSpeech(row, [{ ...probe, start: row.end }]), false);
        assert.deepEqual(makeDraft([row], 22000), ['1\r\n00:00:19,850 --> 00:00:20,850\r\n' + de]);
        assert.deepEqual([row.start, row.end], [19850, 20150]);
    }
});

test('reading warnings use the rendered interval limited by the next subtitle or film end', () => {
    // Ten characters fit exactly into 500 ms at 20 characters per second.
    for (const limit of [1499, 1500]) {
        for (const next of [true, false]) {
            const row = proposal(1000, 1300);
            const rows = next ? [row, proposal(limit, 2000, 'No!', 'Nein!')] : [row];
            const draft = makeDraft(rows, next ? 3000 : limit);
            assert.equal(draft.length, rows.length);
            assert.equal(draft[0], '1\r\n00:00:01,000 --> 00:00:01,' + (limit - 1000) + '\r\nWarte mal!');
            assert.deepEqual([row.start, row.end], [1000, 1300]);
            if (limit === 1499) assert.match(row.reason, /Lesezeit/);
            else assert.equal(row.reason, undefined);
        }
    }
});

test('one millisecond of speech overlap holds the later row while touching intervals remain distinct', () => {
    for (const start of [19999, 20000]) {
        const rows = [proposal(19000, 20000), proposal(start, 21000, 'No!', 'Nein!')];
        const draft = makeDraft(rows, 22000);
        assert.equal(rows[0].status, 'foreign');
        assert.equal(draft[0], '1\r\n00:00:19,000 --> 00:00:20,000\r\nWarte mal!');
        assert.deepEqual([rows[1].start, rows[1].end, rows[1].de], [start, 21000, 'Nein!']);
        if (start === 19999) {
            assert.equal(rows[1].status, 'overlap');
            assert.match(rows[1].reason, /Zeitkonflikt/);
            assert.equal(draft.length, 1);
        } else {
            assert.equal(rows[1].status, 'foreign');
            assert.equal(draft[1], '2\r\n00:00:20,000 --> 00:00:21,000\r\nNein!');
        }
    }
});
