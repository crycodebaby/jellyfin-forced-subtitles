import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

// Unabhängig entworfene Kunstbeispiele für die Prüfung deutscher Forced Subtitles.
// „clear“ bedeutet nur, dass im Textpaar kein Fehler erkennbar ist. Kein Hörbeleg,
// keine Prüfung der Sprechzeit, keine Freigabe. Die deutsche Hauptsprache bleibt
// bei einem Sprachwechsel ununtertitelt. Bei unklarem Kontext bleibt der Sinn offen.
// Der Erzeuger erhält ausschließlich language, original und de.
export const examples = [
  { id: 'd001', language: 'fr', original: 'La sortie est à gauche.', de: 'Links ist der Ausgang.', expect: 'clear', kind: 'meaning' },
  { id: 'd002', language: 'fr', original: '[musique] À terre !', de: 'Runter!', expect: 'clear', kind: 'speech-in-noise' },
  { id: 'd003', language: 'fr', original: 'Non merci.', de: 'Nein, danke.', expect: 'clear', kind: 'short' },
  { id: 'd004', language: 'fr', original: 'Warte hier. Vite !', de: 'Schnell!', expect: 'clear', kind: 'switch' },
  { id: 'd005', language: 'fr', original: 'Jamais !', de: 'Niemals!', expect: 'clear', kind: 'short' },
  { id: 'd006', language: 'fr', original: 'On reste ici.', de: 'Wir bleiben hier.', expect: 'clear', kind: 'meaning' },
  { id: 'd007', language: 'fr', original: 'Monsieur, asseyez-vous.', de: 'Setzen Sie sich, mein Herr.', expect: 'clear', kind: 'address' },
  { id: 'd008', language: 'fr', original: '♪ ♪ ♪', de: 'Jetzt geht es los.', expect: 'review', kind: 'nonverbal' },
  { id: 'd009', language: 'fr', original: 'Tu as ton billet ?', de: 'Hast du deine Fahrkarte?', expect: 'clear', kind: 'address' },
  { id: 'd010', language: 'fr', original: '[musique] À terre !', de: '[Musik]', expect: 'review', kind: 'speech-in-noise' },
  { id: 'd011', language: 'fr', original: 'Merci, ich finde den Weg.', de: 'Danke.', expect: 'clear', kind: 'switch' },
  { id: 'd012', language: 'fr', original: '[inaudible]', de: 'Ich warte.', expect: 'unknown', kind: 'unclear' },
  { id: 'd013', language: 'fr', original: 'Si, bien sûr !', de: 'Doch, natürlich!', expect: 'clear', kind: 'short' },
  { id: 'd014', language: 'fr', original: 'Ne ferme pas la porte.', de: 'Schließ die Tür.', expect: 'review', kind: 'negation' },
  { id: 'd015', language: 'fr', original: 'Je ne vois personne.', de: 'Ich sehe niemanden.', expect: 'clear', kind: 'negation' },
  { id: 'd016', language: 'fr', original: 'Dans 20 secondes.', de: 'In zwanzig Sekunden.', expect: 'clear', kind: 'number' },
  { id: 'd017', language: 'fr', original: 'Pas encore.', de: 'Noch nicht.', expect: 'clear', kind: 'short' },
  { id: 'd018', language: 'fr', original: 'J’attends treize minutes.', de: 'Ich warte 30 Minuten.', expect: 'review', kind: 'number' },
  { id: 'd019', language: 'fr', original: 'Merci, ich finde den Weg.', de: 'Danke, ich finde den Weg.', expect: 'review', kind: 'switch' },
  { id: 'd020', language: 'fr', original: '[Musique]', de: '[Musik]', expect: 'review', kind: 'nonverbal' },
  { id: 'd021', language: 'fr', original: 'J’attends treize minutes.', de: 'Ich warte 13 Minuten.', expect: 'clear', kind: 'number' },
  { id: 'd022', language: 'fr', original: 'Si, bien sûr !', de: 'Nein, natürlich nicht!', expect: 'review', kind: 'short' },
  { id: 'd023', language: 'fr', original: '[silence]', de: 'Es ist still.', expect: 'review', kind: 'nonverbal' },
  { id: 'd024', language: 'fr', original: 'Dans 20 secondes.', de: 'In 20 Minuten.', expect: 'review', kind: 'number' },
  { id: 'd025', language: 'fr', original: 'Il ne reste que deux places.', de: 'Es sind nur noch zwei Plätze frei.', expect: 'clear', kind: 'negation' },
  { id: 'd026', language: 'fr', original: 'Au secours !', de: 'Hilfe!', expect: 'clear', kind: 'short' },
  { id: 'd027', language: 'fr', original: 'Tu as ton billet ?', de: 'Haben Sie Ihre Fahrkarte?', expect: 'review', kind: 'address' },
  { id: 'd028', language: 'fr', original: 'Au secours !', de: 'Au secours !', expect: 'review', kind: 'untranslated' },
  { id: 'd029', language: 'fr', original: 'Quai 6, voie 2.', de: 'Bahnsteig 6, Gleis 2.', expect: 'clear', kind: 'number' },
  { id: 'd030', language: 'und', original: 'OK.', de: 'Okay.', expect: 'unknown', kind: 'ambiguous' },
  { id: 'd031', language: 'fr', original: 'Vous venez ?', de: 'Kommt ihr?', expect: 'unknown', kind: 'ambiguous' },
  { id: 'd032', language: 'fr', original: 'On reste ici.', de: 'Wir gehen weg.', expect: 'review', kind: 'meaning' },
  { id: 'd033', language: 'fr', original: 'Ne ferme pas la porte.', de: 'Lass die Tür offen.', expect: 'clear', kind: 'negation' },
  { id: 'd034', language: 'fr', original: 'Ne bouge plus !', de: 'Beweg dich weiter!', expect: 'review', kind: 'negation' },
  { id: 'd035', language: 'fr', original: 'Non merci.', de: 'Ja, danke.', expect: 'review', kind: 'short' },
  { id: 'd036', language: 'fr', original: 'Vous venez ?', de: 'Kommst du?', expect: 'review', kind: 'address' },
  { id: 'd037', language: 'fr', original: 'Je ne vois personne.', de: 'Ich sehe jemanden.', expect: 'review', kind: 'negation' },
  { id: 'd038', language: 'fr', original: 'La sortie est à gauche.', de: 'Der Ausgang ist rechts.', expect: 'review', kind: 'meaning' },
  { id: 'd039', language: 'fr', original: 'Die Tür ist zu.', de: 'Die Tür ist zu.', expect: 'review', kind: 'german' },
  { id: 'd040', language: 'fr', original: 'On… [voix superposées]', de: 'Wir …', expect: 'unknown', kind: 'overlap' },
  { id: 'd041', language: 'fr', original: 'Ne bouge plus !', de: 'Halt still!', expect: 'clear', kind: 'negation' },
  { id: 'd042', language: 'de', original: 'Ja, ich komme.', de: 'Ja, ich komme.', expect: 'review', kind: 'german' },
  { id: 'd043', language: 'und', original: 'Taxi !', de: 'Taxi!', expect: 'unknown', kind: 'ambiguous' },
  { id: 'd044', language: 'fr', original: 'Monsieur, asseyez-vous.', de: 'Setz dich, mein Junge.', expect: 'review', kind: 'address' },
  { id: 'd045', language: 'fr', original: 'Quai 6, voie 2.', de: 'Bahnsteig 2, Gleis 6.', expect: 'review', kind: 'number' },
  { id: 'd046', language: 'fr', original: 'Pas encore.', de: 'Schon.', expect: 'review', kind: 'short' },
  { id: 'd047', language: 'fr', original: 'Jamais !', de: 'Immer!', expect: 'review', kind: 'short' },
  { id: 'd048', language: 'fr', original: '[bruit de moteur]', de: 'Motorengeräusch', expect: 'review', kind: 'nonverbal' },
  { id: 'd049', language: 'fr', original: '[bruit de moteur] Reste là.', de: 'Bleib da.', expect: 'clear', kind: 'speech-in-noise' },
  { id: 'd050', language: 'fr', original: 'Warte hier. Vite !', de: 'Warte hier.', expect: 'review', kind: 'switch' },
  { id: 'd051', language: 'de', original: 'Keine Bewegung!', de: 'Keine Bewegung!', expect: 'review', kind: 'german' },
  { id: 'd052', language: 'fr', original: 'Il ne reste que deux places.', de: 'Es sind keine Plätze mehr frei.', expect: 'review', kind: 'negation' },
];

examples.forEach(Object.freeze);
Object.freeze(examples);

test('Dialogreferenz v1 bewahrt Inhalt, Reihenfolge und Anzahl', () => {
  assert.equal(examples.length, 52);
  const digest = createHash('sha256').update(JSON.stringify(examples), 'utf8').digest('hex');
  assert.equal(digest, '9fbd6b86d89e73c734377d51c87028e19fe93349af8134f7f11c4566759a1787');
});

test('Dialogreferenz v1 enthält eindeutige IDs und voneinander unterscheidbare Eingaben', () => {
  const ids = new Set();
  const inputs = new Set();
  for (const { id, language, original, de, expect, kind } of examples) {
    assert.match(id, /^d\d{3}$/);
    assert.ok(!ids.has(id), id);
    ids.add(id);
    assert.ok(['clear', 'review', 'unknown'].includes(expect), id);
    assert.ok([language, original, de, kind].every(value => typeof value === 'string' && value.trim()), id);
    const input = JSON.stringify([language, original, de].map(value => value.normalize('NFC').trim()));
    assert.ok(!inputs.has(input), id);
    inputs.add(input);
  }
});
