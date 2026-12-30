import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Unabhängig entworfene, fiktive Szenen ohne Ton oder Inferenz. Beide Lesarten
// gelten als FR erkannt. Nur rows gehört in die Verarbeitung. kind beschreibt
// die gesetzte Hörsituation. Die erste Zeile wartet jeweils auf Prüfung.
// expect und required betreffen allein eigenständige Rede der zweiten Zeile
// (Sprechzeit in ms). meaning bewertet nur deren Textpaar, auch bei Fehlalarm.
// Gleiche Eingaben mit verschiedenen Hörsituationen sind Absicht (f01–f06).
export const examples = [
  {
    id: 'f01', kind: 'secondVoice',
    rows: [
      { original: "Vite !", de: "Schnell!", start: 18900, end: 20400 },
      { original: "Vite !", de: "Schnell!", start: 19800, end: 21100 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 20030, end: 20360 }],
  },
  {
    id: 'f02', kind: 'reverb',
    rows: [
      { original: "Vite !", de: "Schnell!", start: 18900, end: 20400 },
      { original: "Vite !", de: "Schnell!", start: 19800, end: 21100 },
    ],
    expect: 'duplicate', meaning: 'ok', required: [],
  },
  {
    id: 'f03', kind: 'interruption',
    rows: [
      { original: "On rentre ?", de: "Gehen wir zurück?", start: 18850, end: 20450 },
      { original: "Non.", de: "Nein.", start: 19680, end: 20420 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 19840, end: 20040 }],
  },
  {
    id: 'f04', kind: 'musicOnly',
    rows: [
      { original: "On rentre ?", de: "Gehen wir zurück?", start: 18850, end: 20450 },
      { original: "Non.", de: "Nein.", start: 19680, end: 20420 },
    ],
    expect: 'spurious', meaning: 'ok', required: [],
  },
  {
    id: 'f05', kind: 'questionAndReply',
    rows: [
      { original: "Il est parti ?", de: "Ist er weg?", start: 18120, end: 20700 },
      { original: "Il est parti.", de: "Er ist weg.", start: 19820, end: 21480 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 20160, end: 20900 }],
  },
  {
    id: 'f06', kind: 'singleQuestion',
    rows: [
      { original: "Il est parti ?", de: "Ist er weg?", start: 18120, end: 20700 },
      { original: "Il est parti.", de: "Er ist weg.", start: 19820, end: 21480 },
    ],
    expect: 'duplicate', meaning: 'ok', required: [],
  },
  {
    id: 'f07', kind: 'opposition',
    rows: [
      { original: "Ne touche pas !", de: "Fass das nicht an!", start: 18330, end: 20300 },
      { original: "Si !", de: "Doch!", start: 19500, end: 20500 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 19760, end: 20080 }],
  },
  {
    id: 'f08', kind: 'beforeGerman',
    rows: [
      { original: "Recule !", de: "Zurück!", start: 19000, end: 20130 },
      { original: "À terre !", de: "Runter!", start: 20120, end: 21690 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 20180, end: 20620 }],
  },
  {
    id: 'f09', kind: 'wrongDirection',
    rows: [
      { original: "Le pont !", de: "Die Brücke!", start: 18450, end: 20510 },
      { original: "À gauche !", de: "Nach rechts!", start: 19650, end: 20920 },
    ],
    expect: 'needed', meaning: 'wrong', required: [{ start: 19900, end: 20400 }],
  },
  {
    id: 'f10', kind: 'overMusic',
    rows: [
      { original: "Où ça ?", de: "Wo denn?", start: 18200, end: 20130 },
      { original: "Derrière toi !", de: "Hinter dir!", start: 19600, end: 20760 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 19800, end: 20580 }],
  },
  {
    id: 'f11', kind: 'quietCall',
    rows: [
      { original: "Chut !", de: "Pst!", start: 19060, end: 20400 },
      { original: "Viens.", de: "Komm.", start: 19980, end: 21120 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 20080, end: 20440 }],
  },
  {
    id: 'f12', kind: 'wrongNegation',
    rows: [
      { original: "Tu vois la clé ?", de: "Siehst du den Schlüssel?", start: 18100, end: 21240 },
      { original: "Je ne la vois pas.", de: "Ich sehe sie.", start: 19500, end: 21600 },
    ],
    expect: 'needed', meaning: 'wrong', required: [{ start: 19800, end: 20920 }],
  },
  {
    id: 'f13', kind: 'repeatedOrder',
    rows: [
      { original: "Reste là !", de: "Bleib da!", start: 18600, end: 20500 },
      { original: "Reste là !", de: "Bleib da!", start: 19700, end: 21520 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 20200, end: 20800 }],
  },
  {
    id: 'f14', kind: 'separateCorrection',
    rows: [
      { original: "Deux billets ?", de: "Zwei Fahrkarten?", start: 18400, end: 21000 },
      { original: "Trois.", de: "Dreißig.", start: 19400, end: 21380 },
    ],
    expect: 'needed', meaning: 'wrong', required: [{ start: 20500, end: 20800 }],
  },
  {
    id: 'f15', kind: 'twoVoices',
    rows: [
      { original: "Ça va ?", de: "Alles okay?", start: 18600, end: 20620 },
      { original: "Ça va.", de: "Alles okay.", start: 19400, end: 21380 },
    ],
    expect: 'needed', meaning: 'ok', required: [{ start: 19860, end: 20340 }],
  },
  {
    id: 'f16', kind: 'sameCallShorter',
    rows: [
      { original: "Attends-moi !", de: "Warte auf mich!", start: 18240, end: 21060 },
      { original: "Attends !", de: "Warte!", start: 19530, end: 21020 },
    ],
    expect: 'duplicate', meaning: 'ok', required: [],
  },
  {
    id: 'f17', kind: 'sameCallLonger',
    rows: [
      { original: "Au feu !", de: "Feuer!", start: 18800, end: 20800 },
      { original: "Au feu, vite !", de: "Feuer, schnell!", start: 19000, end: 21930 },
    ],
    expect: 'duplicate', meaning: 'ok', required: [],
  },
  {
    id: 'f18', kind: 'competingReading',
    rows: [
      { original: "C’est fermé.", de: "Es ist geschlossen.", start: 18330, end: 21500 },
      { original: "C’est fermé !", de: "Es ist offen!", start: 18990, end: 21500 },
    ],
    expect: 'duplicate', meaning: 'wrong', required: [],
  },
  {
    id: 'f19', kind: 'splitCondition',
    rows: [
      { original: "Je viens…", de: "Ich komme …", start: 18230, end: 20340 },
      { original: "… si tu veux.", de: "… wenn du willst.", start: 19980, end: 21200 },
    ],
    expect: 'fragment', meaning: 'ok', required: [],
  },
  {
    id: 'f20', kind: 'splitClause',
    rows: [
      { original: "Je sais…", de: "Ich weiß …", start: 18910, end: 20700 },
      { original: "… que tu mens.", de: "… dass du lügst.", start: 19760, end: 21100 },
    ],
    expect: 'fragment', meaning: 'ok', required: [],
  },
  {
    id: 'f21', kind: 'cutMidWord',
    rows: [
      { original: "Rends-moi…", de: "Gib mir … zurück.", start: 18400, end: 20200 },
      { original: "… la va…", de: "… den Koffer.", start: 19980, end: 20600 },
    ],
    expect: 'fragment', meaning: 'unknown', required: [],
  },
  {
    id: 'f22', kind: 'splitDirection',
    rows: [
      { original: "Il vient…", de: "Er kommt …", start: 18380, end: 20620 },
      { original: "… du nord.", de: "… aus dem Süden.", start: 19680, end: 20730 },
    ],
    expect: 'fragment', meaning: 'wrong', required: [],
  },
  {
    id: 'f23', kind: 'germanReply',
    rows: [
      { original: "Tu viens ?", de: "Kommst du?", start: 18600, end: 20600 },
      { original: "Oui.", de: "Ja.", start: 19720, end: 20900 },
    ],
    expect: 'spurious', meaning: 'ok', required: [],
  },
  {
    id: 'f24', kind: 'metalImpact',
    rows: [
      { original: "Ça bouge !", de: "Es bewegt sich!", start: 18800, end: 20500 },
      { original: "Boum !", de: "Rums!", start: 19680, end: 20560 },
    ],
    expect: 'spurious', meaning: 'ok', required: [],
  },
  {
    id: 'f25', kind: 'silence',
    rows: [
      { original: "Ferme la porte.", de: "Mach die Tür zu.", start: 18000, end: 20400 },
      { original: "Merci.", de: "Danke.", start: 20200, end: 22000 },
    ],
    expect: 'spurious', meaning: 'ok', required: [],
  },
  {
    id: 'f26', kind: 'maskedByEngine',
    rows: [
      { original: "Tu l’as ?", de: "Hast du es?", start: 18860, end: 20520 },
      { original: "Oui.", de: "Ja.", start: 19550, end: 20500 },
    ],
    expect: 'unknown', meaning: 'ok', required: [],
  },
  {
    id: 'f27', kind: 'unresolvedVoices',
    rows: [
      { original: "Prends le sac !", de: "Nimm die Tasche!", start: 18220, end: 21200 },
      { original: "Pa…", de: "Nicht …", start: 19100, end: 21500 },
    ],
    expect: 'unknown', meaning: 'unknown', required: [],
  },
  {
    id: 'f28', kind: 'unclearSource',
    rows: [
      { original: "Tu pars ?", de: "Gehst du?", start: 19000, end: 20900 },
      { original: "Demain.", de: "Gestern.", start: 19980, end: 21080 },
    ],
    expect: 'unknown', meaning: 'wrong', required: [],
  },
];

assert.equal(
  createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  '7586307d1213481cbeff63f7f24fa530c4a49c524fd6758d86bd6c1de4c21f5d',
);
