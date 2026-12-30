import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Eigene synthetische Hörszenarien. Die Gegenlesungen sind simuliert und können
// auch ohne Sprachereignis vorkommen. Eine fehlende Lesung widerlegt keinen Ruf.
// Gleiche Beobachtungen mit verschiedener Referenz prüfen die Grenzen der Zuordnung.
export const examples = [
  // Der erste leise Ruf verschwindet im Einsatz der Musik.
  { id: 'l01', original: 'Vite !', de: 'Schnell!', kind: 'two', meaning: 'ok',
    required: [[18530, 18810], [20840, 21100]], readings: [[21080, 21360]] },
  { id: 'l02', original: 'Vite !', de: 'Schnell!', kind: 'one', meaning: 'ok',
    required: [[20840, 21100]], readings: [[21080, 21360]] },
  // Kurzer lauter Einsatz im deutschen Satz, kein Sprachwechsel.
  { id: 'l03', original: 'Vite !', de: 'Schnell!', kind: 'german', meaning: 'unknown',
    required: [], readings: [[21080, 21360]] },

  // Nur die frühe Lesung endet gerade noch vor dem ersten Kandidaten.
  { id: 'l04', original: 'Non !', de: 'Nein!', kind: 'one', meaning: 'ok',
    required: [[18410, 18660]], readings: [[18200, 18499]] },
  { id: 'l05', original: 'Non !', de: 'Nein!', kind: 'two', meaning: 'ok',
    required: [[18410, 18660], [19710, 19900]], readings: [[18200, 18499]] },
  { id: 'l06', original: 'Non !', de: 'Nein!', kind: 'music', meaning: 'unknown',
    required: [], readings: [[18200, 18499]] },

  // Das letzte Wort geht in deutschen Anschlussdialog über.
  { id: 'l07', original: 'Ici !', de: 'Dort!', kind: 'two', meaning: 'wrong',
    required: [[19580, 19850], [20980, 21280]], readings: [[21100, 21400]] },
  { id: 'l08', original: 'Ici !', de: 'Dort!', kind: 'one', meaning: 'wrong',
    required: [[20980, 21280]], readings: [[21100, 21400]] },
  { id: 'l09', original: 'Ici !', de: 'Dort!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[21100, 21400]] },

  // Eine leise Silbe oder zwei getrennte Rufe in der Überlappung.
  { id: 'l10', original: 'Toi !', de: 'Du!', kind: 'one', meaning: 'ok',
    required: [[19980, 20180]], readings: [[20199, 20400]] },
  { id: 'l11', original: 'Toi !', de: 'Du!', kind: 'two', meaning: 'ok',
    required: [[19720, 19900], [19980, 20180]], readings: [[20199, 20400]] },
  // Musik und sehr leise Stimme lassen keine sichere Zuordnung zu.
  { id: 'l12', original: 'Toi !', de: 'Du!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[20199, 20400]] },

  // Die Gegenlesung folgt erst nach dem tatsächlichen Ende.
  { id: 'l13', original: 'Va !', de: 'Geh!', kind: 'two', meaning: 'ok',
    required: [[18800, 19020], [20910, 21150]], readings: [[21520, 21800]] },
  { id: 'l14', original: 'Va !', de: 'Geh!', kind: 'one', meaning: 'ok',
    required: [[18800, 19020]], readings: [[21520, 21800]] },
  { id: 'l15', original: 'Va !', de: 'Geh!', kind: 'silent', meaning: 'unknown',
    required: [], readings: [[21520, 21800]] },

  // Die Lesung endet am Beginn des zweiten Kandidaten.
  { id: 'l16', original: 'Debout !', de: 'Hinsetzen!', kind: 'one', meaning: 'wrong',
    required: [[19380, 19720]], readings: [[19340, 19700]] },
  { id: 'l17', original: 'Debout !', de: 'Hinsetzen!', kind: 'two', meaning: 'wrong',
    required: [[19380, 19720], [19820, 20180]], readings: [[19340, 19700]] },
  { id: 'l18', original: 'Debout !', de: 'Hinsetzen!', kind: 'german', meaning: 'unknown',
    required: [], readings: [[19340, 19700]] },

  // Eine doppelte Lesung desselben leisen Einsatzes und ein später Impuls.
  { id: 'l19', original: 'Feu !', de: 'Feuer!', kind: 'two', meaning: 'ok',
    required: [[18460, 18670], [21040, 21280]], readings: [[18380, 18610], [18400, 18620], [21101, 21360]] },
  { id: 'l20', original: 'Feu !', de: 'Feuer!', kind: 'one', meaning: 'ok',
    required: [[18460, 18670]], readings: [[18380, 18610], [18400, 18620], [21101, 21360]] },
  { id: 'l21', original: 'Feu !', de: 'Feuer!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[18380, 18610], [18400, 18620], [21101, 21360]] },

  // Zwei leise Rufe unter Musik ohne Gegenlesung. Gesang als eigene Kontrolle.
  { id: 'l22', original: 'Viens !', de: 'Komm!', kind: 'two', meaning: 'ok',
    required: [[18500, 18770], [20720, 21000]], readings: [] },
  { id: 'l23', original: 'Viens !', de: 'Komm!', kind: 'one', meaning: 'ok',
    required: [[20720, 21000]], readings: [] },
  { id: 'l24', original: 'Viens !', de: 'Komm!', kind: 'music', meaning: 'unknown',
    required: [], readings: [[18500, 18770], [20720, 21000]] },
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  '49613738a83f20f36662206b35b470fb721037ef6ea90e5cdc122665ba60572f');
