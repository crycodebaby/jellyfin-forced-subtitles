import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Frei erfundene Szenen, Zeitangaben in ms. Die beiden langen Kandidaten
// liegen bei [18500, 20400] und [19700, 21100]. Die kurze Gegenlesung ist
// simuliert. Identische Eingaben können verschiedenen Hörsituationen entsprechen.
export const examples = [
  { id: 'i01', original: 'Vite !', de: 'Schnell!', kind: 'two', meaning: 'ok',
    required: [[18710, 18980], [20110, 20430]], readings: [[18710, 18980]] },
  { id: 'i02', original: 'Pas ici !', de: 'Hier!', kind: 'one', meaning: 'wrong',
    required: [[19690, 20200]], readings: [[19810, 20200]] },
  { id: 'i03', original: 'Oui.', de: 'Ja.', kind: 'german', meaning: 'unknown',
    required: [], readings: [[19720, 19920]] },
  { id: 'i04', original: 'Où ça ?', de: 'Wo denn?', kind: 'one', meaning: 'ok',
    required: [[20260, 20650]], readings: [[20260, 20400]] },
  { id: 'i05', original: 'Derrière toi !', de: 'Vor dir!', kind: 'two', meaning: 'wrong',
    required: [[19140, 19980], [19680, 20480]], readings: [[19560, 20060]] },
  { id: 'i06', original: 'Reviens !', de: 'Komm zurück!', kind: 'music', meaning: 'unknown',
    required: [], readings: [[18660, 19180]] },
  { id: 'i07', original: 'Vite !', de: 'Schnell!', kind: 'one', meaning: 'ok',
    required: [[18710, 18980]], readings: [[18710, 18980]] },
  { id: 'i08', original: 'À gauche !', de: 'Nach links!', kind: 'two', meaning: 'ok',
    required: [[18420, 18860], [19910, 20350]], readings: [[19910, 20350]] },
  { id: 'i09', original: 'Non !', de: 'Nein!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[19700, 19910]] },
  { id: 'i10', original: 'Attends !', de: 'Warte!', kind: 'one', meaning: 'ok',
    required: [[20520, 20930]], readings: [[19120, 19530]] },
  { id: 'i11', original: 'Pas ici !', de: 'Hier!', kind: 'two', meaning: 'wrong',
    required: [[19690, 20200], [20200, 20710]], readings: [[19810, 20200]] },
  { id: 'i12', original: 'Qui ?', de: 'Wer?', kind: 'silent', meaning: 'unknown',
    required: [], readings: [[19210, 19480]] },
  { id: 'i13', original: 'C’est fini.', de: 'Es geht los.', kind: 'one', meaning: 'wrong',
    required: [[18240, 18930]], readings: [[18500, 18930]] },
  { id: 'i14', original: 'Oui.', de: 'Ja.', kind: 'two', meaning: 'ok',
    required: [[19510, 19710], [19720, 19920]], readings: [[19720, 19920]] },
  { id: 'i15', original: 'Reviens !', de: 'Komm zurück!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[18660, 19180]] },
  { id: 'i16', original: 'Reviens !', de: 'Komm zurück!', kind: 'one', meaning: 'ok',
    required: [[18660, 19180]], readings: [[18660, 19180]] },
  { id: 'i17', original: 'Attends !', de: 'Warte!', kind: 'two', meaning: 'ok',
    required: [[18810, 19120], [20520, 20930]], readings: [[19120, 19530]] },
  { id: 'i18', original: 'Non !', de: 'Nein!', kind: 'one', meaning: 'ok',
    required: [[19700, 19910]], readings: [[19700, 19910]] },
  { id: 'i19', original: 'Derrière toi !', de: 'Vor dir!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[19560, 20060]] },
  { id: 'i20', original: 'Où ça ?', de: 'Wo denn?', kind: 'two', meaning: 'ok',
    required: [[20260, 20650], [20980, 21370]], readings: [[20260, 20400]] }
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  '11b0182684e3fd14d454e5d9867854af08ca99d8843f6144f08855937fd6803a');
