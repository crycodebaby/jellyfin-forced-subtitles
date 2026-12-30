import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Frei erfundene Szenen. Beide simulierten FR-Fragmente tragen denselben
// Wortlaut und Entwurf. Die Gegenlesungen sind ebenfalls simuliert.
// required bezeichnet hörbare, einzeln notwendige Rufe in ms, ohne Lesezeit.
// Ohne gesicherte fremdsprachige Äußerung bleibt die Bedeutung offen.
export const examples = [
  {
    id: 'r01', original: 'Vite !', de: 'Schnell!', kind: 'two', meaning: 'ok',
    required: [[18730, 19020], [20420, 20750]], readings: [[18660, 19120], [20380, 20720]]
  },
  {
    id: 'r02', original: 'Au secours !', de: 'Hilfe!', kind: 'one', meaning: 'ok',
    required: [[19520, 20380]], readings: [[19400, 20200], [19680, 20480]]
  },
  {
    id: 'r03', original: 'Si !', de: 'Doch!', kind: 'german', meaning: 'unknown',
    required: [], readings: [[18980, 19210], [20420, 20650]]
  },
  {
    // Zweite Stimme fällt der ersten ins Wort.
    id: 'r04', original: 'Lâche ça !', de: 'Halt das fest!', kind: 'two', meaning: 'wrong',
    required: [[19340, 20120], [19930, 20590]], readings: [[19300, 20640]]
  },
  {
    id: 'r05', original: 'Reviens !', de: 'Komm zurück!', kind: 'music', meaning: 'unknown',
    required: [], readings: []
  },
  {
    // Ein Ruf mit Echo.
    id: 'r06', original: 'Ici !', de: 'Hier!', kind: 'one', meaning: 'ok',
    required: [[18610, 19050]], readings: [[18580, 19100], [20180, 20620]]
  },
  {
    // Leise Antwort unter Musik.
    id: 'r07', original: 'Non !', de: 'Nein!', kind: 'two', meaning: 'ok',
    required: [[19080, 19300], [20390, 20570]], readings: [[19010, 19380]]
  },
  {
    id: 'r08', original: 'Encore !', de: 'Noch mal!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[19890, 20420]]
  },
  {
    id: 'r09', original: 'À gauche !', de: 'Nach rechts!', kind: 'one', meaning: 'wrong',
    required: [[20130, 20770]], readings: [[20100, 20840]]
  },
  {
    // Zwei Rufe, der erste durch ein Geräusch teilweise verdeckt.
    id: 'r10', original: 'Recule !', de: 'Zurück!', kind: 'two', meaning: 'ok',
    required: [[18320, 18910], [20520, 21180]], readings: [[20400, 21080]]
  },
  {
    id: 'r11', original: 'Chut !', de: 'Pst!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[18410, 18770], [19550, 19920], [20550, 21000]]
  },
  {
    id: 'r12', original: 'Dépêche-toi !', de: 'Beeil dich!', kind: 'one', meaning: 'ok',
    required: [[19110, 20090]], readings: [[20060, 20840]]
  },
  {
    id: 'r13', original: 'Arrête !', de: 'Mach weiter!', kind: 'two', meaning: 'wrong',
    required: [[18760, 19380], [20180, 20860]], readings: [[18740, 19440], [20120, 20960]]
  },
  {
    id: 'r14', original: 'Oui !', de: 'Ja!', kind: 'silent', meaning: 'unknown',
    required: [], readings: []
  },
  {
    // Dieselbe Gegenlesung wie beim Echo, diesmal zwei Menschen.
    id: 'r15', original: 'Ici !', de: 'Hier!', kind: 'two', meaning: 'ok',
    required: [[18640, 19020], [20210, 20540]], readings: [[18580, 19100], [20180, 20620]]
  },
  {
    // Ein knapper Einwurf zwischen zwei deutschen Sätzen.
    id: 'r16', original: 'Moi !', de: 'Ich!', kind: 'one', meaning: 'ok',
    required: [[19980, 20180]], readings: []
  },
  {
    id: 'r17', original: 'Allez !', de: 'Los!', kind: 'music', meaning: 'unknown',
    required: [], readings: [[18800, 19400], [20240, 20840]]
  },
  {
    // Zwei getrennte Rufe trotz kaum hörbarer Pause.
    id: 'r18', original: 'Va-t’en !', de: 'Geh weg!', kind: 'two', meaning: 'ok',
    required: [[19450, 19910], [19980, 20570]], readings: [[19360, 19950], [19910, 20640]]
  },
  {
    id: 'r19', original: 'Attends !', de: 'Warte!', kind: 'one', meaning: 'ok',
    required: [[19690, 20410]], readings: [[19520, 19870], [19890, 20450], [20480, 20820]]
  },
  {
    id: 'r20', original: 'Pas lui !', de: 'Er ist es!', kind: 'two', meaning: 'wrong',
    required: [[18510, 19090], [21010, 21640]], readings: []
  },
  {
    id: 'r21', original: 'Merci !', de: 'Danke!', kind: 'german', meaning: 'unknown',
    required: [], readings: [[19510, 19960]]
  },
  {
    // Ohne weiteren Kontext ist der Bezug von « feu » unklar.
    id: 'r22', original: 'Feu !', de: 'Schießen!', kind: 'two', meaning: 'unknown',
    required: [[18710, 19030], [19940, 20310]], readings: [[18680, 19070], [19870, 20220], [20020, 20420]]
  },
  {
    id: 'r23', original: 'Ouvre !', de: 'Mach zu!', kind: 'one', meaning: 'wrong',
    required: [[18960, 19520]], readings: [[18660, 19200], [20330, 20880]]
  },
  {
    id: 'r24', original: 'Par ici !', de: 'Hier entlang!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[18600, 19320], [20330, 21020]]
  },
  {
    // Beide Gegenlesungen liegen deutlich nach der jeweiligen Stimme.
    id: 'r25', original: 'Courez !', de: 'Lauft!', kind: 'two', meaning: 'ok',
    required: [[18420, 18990], [19810, 20410]], readings: [[19340, 19950], [20770, 21480]]
  },
  {
    id: 'r26', original: 'Reste ici !', de: 'Bleib hier!', kind: 'one', meaning: 'ok',
    required: [[19710, 20390]], readings: [[19730, 20400]]
  }
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'), '7da99ec6249c1e4ddcedcad5986c63de43435a8e33dcd4da2913ccb1ce10793a');
