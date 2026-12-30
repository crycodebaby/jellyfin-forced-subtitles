import test from 'node:test';
import assert from 'node:assert/strict';
import { guardProposal } from '../tools/studio-audio.mjs';

// Eingefrorene, erfundene Kontrollfälle. Das Urteil betrifft die Auswahl
// für den Entwurf. Es bescheinigt weder Gehörtes noch Übersetzungsqualität.
// Alle Eingangszeilen sind Vorschläge. Eine Rückstellung muss prüfbar bleiben.
const samples = {
    v: [0.98, 0.01], // deutliche Stimme
    b: [0.95, 0.36], // deutliche Stimme vor Hintergrundmusik
    m: [0.03, 0.99],
    n: [0.02, 0.02],
    s: [0, 0],
    x: [0.43, 0.48],
    q: [1.01, 0.01],
};

function cells(sequence) {
    return [...sequence].flatMap((key, index) => {
        if (key === '-') return [];
        const [speech, music] = samples[key];
        return [Object.freeze({ start: index * 480, end: (index + 1) * 480, speech, music })];
    });
}

const line = { language: 'fr', sourceLanguage: 'fr', original: 'Le train arrive.', de: 'Der Zug kommt.' };
const reply = { original: 'Oui.', de: 'Ja.' };
const cases = [
    // Titel, Sollstatus, Beginn und Ende in ms, akustische Zellen, Abweichungen zur Basiszeile
    ['ganzer Satz', 'foreign', 500, 1850, 'nvvvns'],
    ['knappe Antwort innerhalb einer Zelle', 'foreign', 595, 795, 'nvn', reply],
    ['knappe Antwort über Zellgrenze', 'foreign', 870, 1070, 'svvn', reply],
    ['abweichende Schrift', 'foreign', 325, 670, 'vvn',
        { language: 'ja', sourceLanguage: 'ja', original: 'いいえ。', de: 'Nein.' }],
    ['deutliche Stimme vor Musik', 'foreign', 540, 1390, 'mbbm'],
    ['kurze Antwort zwischen Geräuschen', 'foreign', 980, 1340, 'nnvnn', reply],
    ['kurze Antwort vor Anschlussrede', 'foreign', 19830, 20030, 'n'.repeat(41) + 'vvvv', reply],
    ['fremde Stimme nur vor dem Intervall', 'unclear', 960, 1920, 'vvnn'],
    ['fremde Stimme nur nach dem Intervall', 'unclear', 0, 960, 'nnvv'],
    ['Stille', 'unclear', 480, 1920, 'sssss'],
    ['Rauschen trotz zweiter Bestätigung', 'unclear', 90, 10940, 'n'.repeat(23)],
    ['Stimme erst am Ende', 'unclear', 0, 16320, 'n'.repeat(31) + 'vvv'],
    ['Stimme nur am Anfang', 'unclear', 0, 16320, 'vvv' + 'n'.repeat(31)],
    ['zwei Inseln mit langer Lücke', 'unclear', 0, 9600, 'vv' + 's'.repeat(16) + 'vv'],
    ['Gesangshinweis', 'unclear', 0, 1440, 'mmm', { musicOnly: true, original: '♪ Le train arrive ♪' }],
    ['unsicherer Übergang', 'unclear', 0, 960, 'xx', { mixedAudio: true }],
    ['deutsche Umformulierung', 'unclear', 0, 1440, 'vvv',
        { language: 'de', sourceLanguage: 'de', original: 'Der Zug fährt ein.' }],
    ['Sprachwechsel ohne Wortgrenzen', 'unclear', 0, 1440, 'vvv',
        { language: 'de', sourceLanguage: 'mixed', original: 'Oui. Bleib hier.', de: 'Ja.' }],
    ['widersprüchliche Lesarten', 'unclear', 0, 1440, 'vvv', { otherLanguage: 'de', conflict: true }],
    ['unbestimmte Sprache', 'unclear', 0, 1440, 'vvv',
        { language: 'und', sourceLanguage: 'und', original: 'Ora venti na.' }],
    ['fehlende akustische Evidenz', 'unclear', 0, 1440, ''],
    ['fehlender Mittelteil', 'unclear', 0, 3840, 'v------v'],
    ['ungültige Wahrscheinlichkeit', 'unclear', 0, 1440, 'qqq'],
];

for (const [index, [name, expected, start, end, sequence, patch]] of cases.entries()) {
    test('Blindprobe / ' + name, () => {
        const input = Object.freeze({
            id: index + 1, start, end, ...line, status: 'foreign', audit: 'ok',
            speechConfirmed: true, wordConfidence: 0.94, ...patch,
        });
        const evidence = Object.freeze({ frames: Object.freeze(cells(sequence)) });
        const output = guardProposal(input, evidence);
        assert.notStrictEqual(output, input);
        for (const key of ['id', 'start', 'end', 'original']) {
            assert.equal(output[key], input[key], key);
        }
        assert.equal(output.status, expected);
        if (expected === 'foreign') assert.equal(output.de, input.de);
        else assert.match(output.reason, /\S/);
    });
}
