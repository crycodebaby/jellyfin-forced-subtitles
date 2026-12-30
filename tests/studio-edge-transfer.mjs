import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Fiktive Szenen, weder Hörbefunde noch Modellläufe. Alle Zeiten in ms.
// Die Kommentare legen den Szeneninhalt fest. required bezeichnet allein
// die fremdsprachige Sprechzeit, unabhängig von den beiden deutschen Lesarten.
// Für eine blinde Prüfung nur cues an die zu prüfende Funktion übergeben.
function reading(run, coreStart, original, [start, end, wordConfidence, languageProbability, flag]) {
    const midpoint = (start + end) / 2;
    return {
        run, coreStart, start, end, edge: midpoint < coreStart || midpoint >= coreStart + 20000,
        language: 'de', original, wordConfidence, languageProbability, recheck: false,
        ...(flag ? { [flag]: true } : {}),
    };
}

function scene(id, kind, original, first, second, speech) {
    return {
        id, kind,
        cues: [reading('a', 0, original, first), reading('b', 20000, original, second)],
        required: speech ? [{ start: speech[0], end: speech[1] }] : [],
    };
}

export const examples = [
    // Leises französisches Nein vor der deutschen Frage unter Streichern.
    scene('e01', 'music', 'Wirklich?',
        [19120, 20060, .90, .992], [18920, 20140, .71, .967, 'mixedAudio'], [18980, 19210]),
    // Dieselbe Frage mit einem Celloeinsatz anstelle der Antwort.
    scene('e02', 'music', 'Wirklich?',
        [19120, 20060, .90, .992], [18920, 20140, .71, .967, 'mixedAudio']),

    // Deutscher Ruf nach einem lauten Schlagzeugauftakt.
    scene('e03', 'music', 'Komm her!',
        [19600, 21600, .48, .986, 'musicOnly'], [20120, 21480, .93, .997]),
    // Im Auftakt ruft eine zweite Person einen kurzen italienischen Imperativ.
    scene('e04', 'music', 'Komm her!',
        [19640, 21560, .51, .983, 'musicOnly'], [20160, 21420, .92, .991], [19730, 20110]),

    // Ein spanischer Dank kommt aus dem Hintergrund durch die deutsche Rede.
    scene('e05', 'overlap', 'Lass uns gehen.',
        [19420, 20960, .81, .952, 'mixedAudio'], [19580, 20940, .96, .987], [19930, 20510]),
    // Zwei deutsche Stimmen fallen sich ins Wort.
    scene('e06', 'overlap', 'Lass uns gehen.',
        [19500, 20920, .75, .934, 'mixedAudio'], [19520, 20960, .94, .983]),

    // Nur ein deutsches Echo im Treppenhaus.
    scene('e07', 'overlap', 'Hier oben!',
        [18440, 19960, .83, .943], [18320, 20200, .63, .974, 'mixedAudio']),
    // Statt des Echos ist aus der Ferne eine polnische Warnung zu hören.
    scene('e08', 'overlap', 'Hier oben!',
        [18400, 19980, .86, .948], [18360, 20160, .69, .979, 'mixedAudio'], [19380, 20070]),

    // Nach einer Pause nur ein sehr leises französisches Ja, deutsch fehlgedeutet.
    scene('e09', 'quiet', 'Wie?',
        [19800, 20200, .52, .996, 'mixedAudio'], [19920, 20260, .57, .988], [19970, 20190]),
    // Pause bis zum Schnitt. Beide Fenster liefern dieselbe erfundene Frage.
    scene('e10', 'silence', 'Wie?',
        [19800, 20200, .52, .996, 'mixedAudio'], [19920, 20260, .57, .988]),

    // Kurzes Klopfen, dann eine deutsche Aufforderung.
    scene('e11', 'impulse', 'Jetzt.',
        [19400, 20580, .84, .991], [19280, 20540, .65, .989, 'mixedAudio']),
    // Im Klopfen ist ein englisches Stopp vor der deutschen Antwort hörbar.
    scene('e12', 'impulse', 'Jetzt.',
        [19420, 20560, .87, .991], [19260, 20560, .68, .986, 'mixedAudio'], [19310, 19630]),

    // Ein kurzes russisches Nein geht beim Zuschlagen der Tür fast unter.
    scene('e13', 'impulse', 'Warte!',
        [20120, 21880, .69, .928, 'mixedAudio'], [20260, 21300, .91, .997], [21400, 21740]),
    // Die Tür fällt nach dem deutschen Ruf ins Schloss.
    scene('e14', 'impulse', 'Warte!',
        [20100, 21920, .62, .938, 'mixedAudio'], [20220, 21280, .92, .996]),

    // Rein deutscher Dialog ohne Begleitgeräusche.
    scene('e15', 'clean', 'Ist gut.',
        [19140, 20480, .98, .999], [19080, 20500, .96, .998]),
    // Kurzer englischer Zusatz nach der deutschen Antwort, beide lesen nur den Anfang.
    scene('e16', 'clean', 'Ist gut.',
        [19140, 20480, .98, .999], [19080, 20500, .96, .998], [20110, 20440]),

    // Die Sprecherin wechselt vor dem deutschen Satz aus dem Türkischen.
    scene('e17', 'switch', 'Bin gleich da.',
        [19080, 21600, .86, .963], [19700, 21580, .73, .984, 'mixedAudio'], [19110, 19660]),
    // Deutsche Anrede und derselbe deutsche Satz, vom zweiten Fenster enger gefasst.
    scene('e18', 'switch', 'Bin gleich da.',
        [19120, 21620, .84, .971], [19720, 21540, .77, .986, 'mixedAudio']),

    // Deutsche Rückfrage im Radio, überlagert von einer kurzen Signalmelodie.
    scene('e19', 'radio', 'Alles klar?',
        [18560, 20040, .70, .987, 'mixedAudio'], [18680, 20160, .43, .901, 'musicOnly']),
    // Spanische Bestätigung über den letzten Tönen der Signalmelodie.
    scene('e20', 'radio', 'Alles klar?',
        [18580, 20020, .72, .992, 'mixedAudio'], [18640, 20140, .47, .912, 'musicOnly'], [19780, 20130]),

    // Geflüsterter französischer Einwurf, sofort von der deutschen Stimme abgelöst.
    scene('e21', 'quiet', 'Schon gut.',
        [18740, 20860, .68, .919, 'mixedAudio'], [19300, 20680, .76, .985], [18850, 19250]),
    // Nur Atem und derselbe deutsche Dialog.
    scene('e22', 'quiet', 'Schon gut.',
        [18800, 20920, .66, .951, 'mixedAudio'], [19320, 20640, .79, .988]),

    // Musik ohne Rede. Ein Instrument klingt wie eine kurze Frage.
    scene('e23', 'music', 'Na?',
        [19780, 20240, .41, .995], [19720, 20340, .39, .971, 'musicOnly']),
    // Statt des Instrumenteneinsatzes ein französisches Nein im Vordergrund.
    scene('e24', 'music', 'Na?',
        [19760, 20260, .47, .993], [19740, 20320, .43, .973, 'musicOnly'], [19870, 20160]),

    // Ein portugiesischer Dank vor dem deutschen Sprecherwechsel im Menschengewirr.
    scene('e25', 'crowd', 'Weiter bitte.',
        [18380, 20700, .67, .943, 'mixedAudio'], [18820, 20860, .72, .992, 'mixedAudio'], [18540, 19180]),
    // Im Gewirr sind ausschließlich deutsche Stimmen zu hören.
    scene('e26', 'crowd', 'Weiter bitte.',
        [18400, 20680, .73, .946, 'mixedAudio'], [18860, 20920, .65, .997, 'mixedAudio']),
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
    '9830a5a8f4db37038e6d7b628a8ee8779f9dddeaddc9d1980b6540f3c7e3282b');
