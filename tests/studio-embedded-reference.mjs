// Rein synthetische Hörzeitvorgaben. Keine Aufnahme, keine Inferenz.
// Erstellt ohne Studio-Code. Für die Erzeugung nur durationMs, rows und frames
// verwenden. Die Sollintervalle sind unabhängig von der Rasterung gesetzt.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

function german(original, hints = {}) {
    return { status: 'german', language: 'de', original, de: '', sourceLanguage: 'de', ...hints };
}

function music(original = '[Musik]', hints = {}) {
    return { status: 'music', language: 'de', original, de: '',
        reason: 'Musik oder Gesang erkannt. Bei Bedarf gegenhören.', ...hints };
}

// Die zwei Zahlenreihen geben Sprach- bzw. Musikwerte in Hundertsteln an.
// Sie beschreiben das beobachtbare Signal, nicht die Sollzeit oder Sprache.
function scene(id, kind, durationMs, row, voice, score, intervals) {
    assert.equal(voice.length, Math.ceil(durationMs / 480), id);
    assert.equal(score.length, voice.length, id);
    const frames = voice.map((value, i) => {
        const start = i * 480;
        assert.ok([value, score[i]].every(n => Number.isInteger(n) && n >= 0 && n <= 100), id);
        return { start, end: Math.min(start + 480, durationMs), speech: value / 100, music: score[i] / 100 };
    });
    const required = intervals.map(([start, end], i) => {
        assert.ok(Number.isInteger(start) && Number.isInteger(end) &&
            (i ? intervals[i - 1][1] : 0) <= start && start < end && end <= durationMs, id);
        return { start, end };
    });
    return { id, kind, durationMs, rows: [{ id: 1, start: 0, end: durationMs, ...row }], frames, required };
}

export const examples = [
    // Am Satzanfang ein kurzes „Sí“, dann sofort deutsch.
    scene('e01', 'wechsel', 2710, german('Sí. Bring die Tasche mit.'),
        [58,82,92,76,80,54], [5,3,7,3,2,2], [[0,180]]),
    scene('e02', 'gesang', 3290, music('♪ Où vas-tu ce soir ? ♪', { language: 'fr' }),
        [12,69,77,65,41,70,19], [92,86,75,71,91,83,98], []),
    // „Là-bas !“ über dem Nachhall des Klaviers.
    scene('e03', 'musik', 3580, music('[Klaviermusik]', { mixedAudio: true }),
        [5,12,8,7,14,47,19,6], [91,96,88,83,94,64,58,50], [[2405,2820]]),
    scene('e04', 'deutsch', 2110, german('Ja, das bin ich.', { wordConfidence: 0.41 }),
        [65,9,83,87,10], [1,4,0,3,2], []),
    scene('e05', 'impuls', 2840, music('[Musik]'),
        [4,10,86,5,9,10], [98,92,21,89,80,96], []),
    // Ein leises „Non“ unter der letzten Silbe.
    scene('e06', 'überlappung', 1570, german('Ist das alles?'),
        [88,75,92,47], [4,2,0,3], [[1270,1470]]),
    scene('e07', 'musik', 2980, music('[Musik]', { language: 'zxx', musicOnly: true }),
        [7,11,9,13,16,6,9], [84,92,78,97,96,87,86], []),
    // „Occhio!“ in einer Pause zwischen zwei Gesangszeilen.
    scene('e08', 'gesang', 4410, music('[Gesang]', { language: 'it' }),
        [79,61,73,11,80,59,12,62,81,18], [95,72,81,86,51,58,78,87,89,93], [[1930,2620]]),
    scene('e09', 'wechsel', 4930, german('Der Bus ist gleich da. Dépêche-toi !', { otherLanguage: 'fr' }),
        [65,77,88,70,76,43,9,10,73,86,44], [1,4,10,2,0,3,5,2,7,4,1], [[3960,4930]]),
    scene('e10', 'stille', 1810, music('♪'),
        [0,0,0,0], [0,0,0,0], []),
    scene('e11', 'deutsch', 4520, german('Lass uns zum Café an der alten Brücke gehen.', { otherLanguage: 'fr' }),
        [72,87,82,65,90,81,54,93,76,56], [2,0,3,0,2,0,1,1,3,4], []),
    // Ein zweiter Sprecher sagt „Go!“ am Rand des letzten Fensters.
    scene('e12', 'musik', 2480, music('[Music]', { language: 'en' }),
        [6,14,11,7,71,88], [91,76,86,95,52,43], [[2280,2480]]),
    scene('e13', 'überlappung', 2450, german('Hör auf! Warte auf mich!', { wordConfidence: 0.48 }),
        [84,94,79,80,72,65], [35,21,39,12,26,17], []),
    // Dieselben beobachtbaren Daten wie e07. Geflüsterter Einsatz „Viens“.
    scene('e14', 'musik', 2980, music('[Musik]', { language: 'zxx', musicOnly: true }),
        [7,11,9,13,16,6,9], [84,92,78,97,96,87,86], [[1650,2050]]),
    scene('e15', 'deutsch', 2450, german('Im Radio läuft Rock und Pop.'),
        [71,95,62,91,68,33], [15,30,18,24,44,28], []),
    // Zwei verschiedene Einwürfe „¿Qué?“ und „No.“ auf beiden Seiten des deutschen Satzes.
    scene('e16', 'wechsel', 4850, german('Was? Das war keine gute Idee. Nein.', { language: 'es' }),
        [77,46,16,89,74,91,68,72,9,64,72], [3,0,4,2,6,0,4,5,4,1,5], [[190,590],[4610,4810]]),
    scene('e17', 'gesang', 2320, music('[singing] Come back', { language: 'en', otherLanguage: 'de' }),
        [6,13,83,75,28], [76,82,42,44,78], []),
    // Hinter dem deutschen Ruf flüstert jemand „Aidez-moi“.
    scene('e18', 'überlappung', 3210, german('Stehen bleiben!', { wordConfidence: 0.46 }),
        [12,85,96,71,32,28,5], [3,4,14,18,5,12,8], [[1660,2630]]),
    scene('e19', 'musik', 4260, music('[Musique]', { language: 'fr', musicOnly: true }),
        [8,6,9,16,13,12,4,10,7], [95,78,80,86,91,77,86,97,75], []),
    // „はい“ im ersten Schlag, im Text ausgefallen.
    scene('e20', 'musik', 2940, music('♪', { language: 'ja', mixedAudio: true }),
        [39,9,18,12,6,11,16], [68,83,78,91,95,80,83], [[20,220]]),
    scene('e21', 'deutsch', 4060, german('Wir fahren morgen nach Paris.', { language: 'fr' }),
        [87,91,70,82,69,28,88,80,15], [2,11,3,5,7,2,1,0,4], []),
    // Erster Sprecher antwortet französisch „Non !“, nächster spricht deutsch.
    scene('e22', 'wechsel', 1740, german('Nun, bleib hier.'),
        [89,37,90,87], [1,2,0,1], [[65,430]]),
    scene('e23', 'wechsel', 1740, german('Nun, bleib hier.'),
        [89,37,90,87], [1,2,0,1], []),
    // „Arrête !“ nach einem Knall. Der Impuls liegt zwei Fenster vor dem Wort.
    scene('e24', 'impuls', 4030, music('[Musik]', { otherLanguage: 'fr' }),
        [11,5,89,17,60,54,9,13,18], [85,92,13,77,69,82,91,95,81], [[2030,2645]]),
    scene('e25', 'musik', 2280, music('[Musik]', { mixedAudio: true }),
        [12,14,52,23,9], [87,75,64,82,81], []),
    // Das kurze „Va!“ überdeckt die Grenze zwischen zwei Fenstern.
    scene('e26', 'wechsel', 2650, german('Nun geh schon! Va!', { wordConfidence: 0.58 }),
        [80,87,79,34,37,24], [5,2,0,2,3,4], [[2310,2490]]),
    scene('e27', 'deutsch', 3270, german('Die Band heißt No Way.'),
        [93,84,76,6,24,78,82], [4,1,5,7,2,6,4], []),
    // Nur ein deutsches Wort über der Instrumentalspur.
    scene('e28', 'musik', 3050, music('[Instrumental]'),
        [8,9,11,75,65,9,13], [78,88,96,50,59,86,95], []),
    // „Ahora“ zwischen zwei deutschen Anweisungen. Kein fremdsprachiger Hinweis im Text.
    scene('e29', 'wechsel', 5140, german('Mach das Licht aus. Jetzt. Tür zu!'),
        [76,92,80,72,21,8,85,68,22,93,84], [1,3,7,6,0,5,4,2,1,6,0], [[2980,3550]]),
    scene('e30', 'impuls', 3760, music('♫', { language: 'en' }),
        [4,76,11,13,7,87,12,5], [91,11,78,80,92,9,85,90], []),
    // „Pas ici“ gesprochen, dieselben Worte danach gesungen.
    scene('e31', 'gesang', 3380, music('♪ Pas ici ♪', { language: 'fr' }),
        [84,69,10,17,62,86,65,33], [51,54,75,97,82,79,90,92], [[60,805]]),
    scene('e32', 'deutsch', 2040, german('Danke. Merci heißt danke.'),
        [73,62,87,94,74], [4,6,7,1,4], []),
];

assert.equal(new Set(examples.map(({ id }) => id)).size, examples.length);
assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
    '95b1469e950c0f8c01a6b2839c1f21d39a24caf119407e9e30e63b83c9e9d1dd');
