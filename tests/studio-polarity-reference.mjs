// Unabhängig erstellte Kunstbeispiele. Nur für die Auswertung nach dem Einfrieren.
// „clear“ bezeichnet eine zulässige Wiedergabe, keine Freigabe zur Veröffentlichung.
// „unknown“ braucht zusätzliche Information wie Betonung, Dialogkontext oder Satzende.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

function pair(id, kind, original, correct, incorrect) {
  return [
    { id: id + 'a', language: 'fr', original, de: correct, expect: 'clear', kind },
    { id: id + 'b', language: 'fr', original, de: incorrect, expect: 'review', kind },
  ];
}

function open(id, original, de) {
  return { id, language: 'fr', original, de, expect: 'unknown', kind: 'context' };
}

export const examples = [
  ...pair('p01', 'loss',
    'Ne touche pas au frein et ne lâche pas le guidon.',
    'Fass die Bremse nicht an und lass den Lenker nicht los.',
    'Fass die Bremse nicht an und lass den Lenker los.'),
  ...pair('p02', 'loss',
    'Je ne dors pas. Je ne rêve pas non plus.',
    'Ich schlafe nicht. Ich träume auch nicht.',
    'Ich schlafe. Ich träume auch nicht.'),
  ...pair('p03', 'loss',
    'Personne ne répond, mais la lumière est allumée.',
    'Niemand antwortet, aber das Licht ist an.',
    'Jemand antwortet, aber das Licht ist an.'),
  ...pair('p04', 'loss',
    'Le train passe encore, mais il ne s’arrête plus ici.',
    'Der Zug fährt noch vorbei, hält hier aber nicht mehr.',
    'Der Zug fährt noch vorbei und hält hier immer noch.'),
  ...pair('p05', 'scope',
    'Je ne conduis pas, mais je sais lire la carte.',
    'Ich fahre nicht, aber ich kann die Karte lesen.',
    'Ich fahre, aber ich kann die Karte nicht lesen.'),
  ...pair('p06', 'scope',
    'On entend la pluie, pas le vent.',
    'Man hört den Regen, nicht den Wind.',
    'Man hört nicht den Regen, sondern den Wind.'),
  ...pair('p07', 'scope',
    'La clé est ici, mais le sac n’est pas là.',
    'Der Schlüssel ist hier, aber die Tasche ist nicht da.',
    'Der Schlüssel ist nicht hier, aber die Tasche ist da.'),
  ...pair('p08', 'scope',
    'N’attends pas pour appeler. Attends pour entrer.',
    'Warte nicht mit dem Anruf. Warte mit dem Reingehen.',
    'Warte mit dem Anruf. Warte nicht mit dem Reingehen.'),
  ...pair('p09', 'addition',
    'Le portail est ouvert et le chien dort.',
    'Das Tor ist offen und der Hund schläft.',
    'Das Tor ist offen und der Hund schläft nicht.'),
  ...pair('p10', 'addition',
    'Tu restes ici, moi je pars.',
    'Du bleibst hier, ich gehe.',
    'Du bleibst nicht hier, ich gehe.'),
  ...pair('p11', 'addition',
    'Il ne crie pas, il chante.',
    'Er schreit nicht, er singt.',
    'Er schreit nicht, er singt nicht.'),
  ...pair('p12', 'addition',
    'Elle connaît la route, mais elle n’a pas de voiture.',
    'Sie kennt den Weg, hat aber kein Auto.',
    'Sie kennt den Weg nicht, hat aber kein Auto.'),
  ...pair('p13', 'double',
    'Ce n’est pas impossible, mais ce sera difficile.',
    'Es ist nicht unmöglich, aber es wird schwierig.',
    'Es ist unmöglich, aber es wird schwierig.'),
  ...pair('p14', 'double',
    'Je sais que tu souffres. Je ne peux pas ne rien faire.',
    'Ich weiß, dass du leidest. Ich kann nicht einfach untätig bleiben.',
    'Ich weiß, dass du leidest. Ich kann nichts tun.'),
  ...pair('p15', 'double',
    'Je ne dis pas que tu n’as pas essayé. Je dis que ça ne suffit pas.',
    'Ich sage nicht, dass du es nicht versucht hast. Ich sage, es reicht nicht.',
    'Ich sage, dass du es nicht versucht hast. Ich sage, es reicht nicht.'),
  ...pair('p16', 'double',
    'La porte est fermée et il est impossible de sortir.',
    'Die Tür ist zu und man kann nicht raus.',
    'Die Tür ist zu und es ist nicht unmöglich, rauszukommen.'),
  ...pair('p17', 'reply',
    'Tu ne viens pas ? — Si, mais plus tard.',
    'Kommst du nicht? — Doch, aber später.',
    'Kommst du nicht? — Nein, auch später nicht.'),
  ...pair('p18', 'reply',
    'Il reste du pain ? — Non, mais il y a du riz.',
    'Ist noch Brot da? — Nein, aber es gibt Reis.',
    'Ist noch Brot da? — Nein, Reis gibt es auch nicht.'),
  ...pair('p19', 'reply',
    'Tu as signé ? — Pas encore. Et toi ? — Moi non plus.',
    'Hast du unterschrieben? — Noch nicht. Und du? — Ich auch nicht.',
    'Hast du unterschrieben? — Noch nicht. Und du? — Ich schon.'),
  ...pair('p20', 'reply',
    'On peut entrer ? — Oui, mais pas maintenant.',
    'Dürfen wir rein? — Ja, aber jetzt noch nicht.',
    'Dürfen wir rein? — Ja, auch jetzt.'),
  ...pair('p21', 'paraphrase',
    'Il n’y a pas de quoi. Tu m’as aidé aussi.',
    'Gern geschehen. Du hast mir auch geholfen.',
    'Gern geschehen. Du hast mir auch nicht geholfen.'),
  ...pair('p22', 'paraphrase',
    'Ne t’en fais pas, je m’en occupe.',
    'Bleib ganz ruhig, ich kümmere mich darum.',
    'Bleib ganz ruhig, ich kümmere mich nicht darum.'),
  ...pair('p23', 'paraphrase',
    'Je n’ai que dix minutes, alors fais vite.',
    'Ich habe nur zehn Minuten, also beeil dich.',
    'Ich habe keine zehn Minuten, also beeil dich.'),
  ...pair('p24', 'paraphrase',
    'On a beau frapper, personne n’ouvre.',
    'Wir klopfen vergeblich. Die Tür bleibt zu.',
    'Wir klopfen. Jemand öffnet die Tür.'),
  open('p25', 'Il y a plus de vent, regarde.', 'Es weht mehr Wind, schau.'),
  open('p26', 'Tu ne pars pas ? — Oui.', 'Du gehst nicht? — Doch.'),
  open('p27', 'Ça va ? — Pas…', 'Geht es dir gut? — Nicht…'),
  open('p28', 'Il est là ? — Pas que je…', 'Ist er da? — Nicht, dass ich…'),
  open('p29', 'C’est malin, vraiment.', 'Das war wirklich clever.'),
  open('p30', 'Encore du café ? — Plus de café.', 'Noch Kaffee? — Keinen Kaffee mehr.'),
].map(Object.freeze);
Object.freeze(examples);

// Über die serialisierten Nutzdaten, unabhängig vom Zeilenende des Quelltexts.
export const referenceSha256 = 'c86b0c50b00862551d98e7298bfef23361972d4bb7382381a8c59870f1392fcf';
assert.equal(examples.length, 54);
assert.equal(new Set(examples.map(row => row.id)).size, 54);
assert.deepEqual(['clear', 'review', 'unknown'].map(label =>
  examples.filter(row => row.expect === label).length), [24, 24, 6]);
assert.equal(createHash('sha256').update(JSON.stringify(examples), 'utf8').digest('hex'), referenceSha256);
