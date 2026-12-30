// Fiktive Szenen ohne Tonmaterial. Nur cues sind Eingaben für die Auswertung.
// required beschreibt die fremde Rede in der Szene (ms), keine Mindestanzeigezeit.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

function pair(id, kind, original, first, second, speech) {
    const cues = [first, second].map(([start, end, hint], i) => {
        const run = i === 0 ? 'a' : 'b';
        const coreStart = i * 20_000;
        const center = (start + end) / 2;
        const edge = center < coreStart || center >= coreStart + 20_000;
        const evidence = hint === 'mixed' ? {mixedAudio:true} : hint === 'music' ? {musicOnly:true} : {};
        return {run, coreStart, start, end, edge, language:'de', original, ...evidence};
    });
    const required = speech ? [{start:speech[0], end:speech[1]}] : [];
    return {id, kind, cues, required};
}

export const examples = [
    pair('e01', 'leise Antwort', 'Gut.', [19620,20700,'mixed'], [19780,20880], [20050,20280]),
    pair('e02', 'deutsche Antwort', 'Ja.', [19000,20100], [19180,20220,'mixed']),
    pair('e03', 'Zusatzstimme', 'Mach weiter.', [18700,20360], [19040,20500,'mixed'], [19680,20080]),
    pair('e04', 'Gesang', 'Bleib hier.', [19800,21520,'mixed'], [20000,21440,'music']),
    pair('e05', 'Sprache unter Musik', 'Komm.', [19240,20320,'mixed'], [19100,20200], [19540,19900]),
    pair('e06', 'Impuls', 'Was?', [19740,20740], [19820,20900,'mixed']),
    pair('e07', 'deutscher Dialog', 'Leise.', [19240,20500], [19360,20640]),
    pair('e08', 'Sprachwechsel', 'Jetzt los!', [19420,20580,'mixed'], [19360,20860,'mixed'], [19820,20160]),
    pair('e09', 'Musik', 'Weiter.', [18800,20120,'music'], [18920,20280,'music']),
    pair('e10', 'leise Antwort', 'Nein.', [18880,20020], [19020,20080,'mixed'], [19500,19690]),
    pair('e11', 'deutsche Zusatzstimme', 'Mach weiter.', [18700,20360], [19040,20500,'mixed']),
    pair('e12', 'Sprache unter Musik', 'Alle raus!', [19800,21800,'mixed'], [19980,21960,'music'], [20200,21100]),
    pair('e13', 'Zusatzstimme', 'Einen Moment.', [19140,20700,'mixed'], [19320,20940], [19440,19880]),
    pair('e14', 'deutscher Dialog', 'Wo bist du?', [19660,21340,'mixed'], [19520,21200]),
    pair('e15', 'Sprachwechsel', 'Halt!', [19480,20600], [19400,20500,'mixed'], [19900,20180]),
    pair('e16', 'Gesang', 'Geh.', [18600,19900,'music'], [18820,20000,'mixed']),
    pair('e17', 'leise Antwort', 'Schon gut.', [19360,20720], [19540,20920], [20180,20400]),
    pair('e18', 'Musik', 'Da.', [20080,21420,'music'], [20140,21320,'mixed']),
    pair('e19', 'Sprache unter Musik', 'Zurück!', [19040,20300,'music'], [19120,20480,'mixed'], [19480,20060]),
    pair('e20', 'Impuls', 'Stopp!', [19300,20340,'mixed'], [19220,20260,'mixed']),
    pair('e21', 'Zusatzstimme', 'Alles klar?', [19260,21020], [19440,21240,'mixed'], [20300,20760]),
    pair('e22', 'deutscher Dialog', 'Gut.', [19620,20700,'mixed'], [19780,20880]),
    pair('e23', 'Sprachwechsel', 'Noch mal.', [18560,20400,'mixed'], [18400,20140], [18780,19360]),
    pair('e24', 'deutscher Dialog', 'Bitte.', [19500,20500], [19480,20580,'mixed']),
    pair('e25', 'leise Antwort', 'Da lang.', [19780,21120,'music'], [19680,20980,'music'], [20180,20500]),
    pair('e26', 'Gesang', 'Steh auf.', [19120,20920,'mixed'], [19300,21180,'mixed']),
    pair('e27', 'Sprache unter Musik', 'Alles gut.', [19400,20900,'mixed'], [19200,20720,'music'], [19860,20340]),
    pair('e28', 'deutscher Dialog', 'Komm her.', [19380,20580,'mixed'], [19520,20640])
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
    '20badf031f2f87b791491801010ad7a1a2d36f48731dea547bd40057bc9541b5', 'Die versiegelte Fensterreferenz hat sich geändert.');
