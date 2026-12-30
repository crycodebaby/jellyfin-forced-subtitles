// Unabhängig entworfene Textpaare ohne Medien- oder Modellausgaben.
// „clear“ kennzeichnet eine sinngemäße Variante in dieser Probe, keine Freigabe.
// Bei „unknown“ fehlt die vorangegangene Frage oder der Bezug des Ausdrucks.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const pairs = [
  ['place', 'Oui, mais pas ici.', 'Ja, aber nicht hier.', 'Ja, aber hier.'],
  ['place', 'Non, pas dans la cuisine.', 'Nein, nicht in der Küche.', 'Nein, in der Küche.'],
  ['place', 'Oui, seulement dehors.', 'Ja, nur draußen.', 'Ja, auch draußen.'],
  ['time', 'Oui, mais pas ce soir.', 'Ja, aber heute Abend nicht.', 'Ja, aber heute Abend.'],
  ['time', 'Non, pas encore.', 'Nein, noch nicht.', 'Nein, nicht mehr.'],
  ['time', 'Oui, dès demain.', 'Ja, ab morgen.', 'Ja, bis morgen.'],
  ['exception', 'Oui, tous sauf toi.', 'Ja, alle außer dir.', 'Ja, alle, auch du.'],
  ['exception', 'Non, sauf le dimanche.', 'Nein, außer sonntags.', 'Nein, auch sonntags nicht.'],
  ['exception', 'Oui, mais pas sans elle.', 'Ja, aber nur mit ihr.', 'Ja, aber nur ohne sie.'],
  ['everyday', 'Non, je ne prends pas de café.', 'Nein, ich nehme keinen Kaffee.', 'Nein, ich nehme Kaffee.'],
  ['everyday', 'Oui, la porte est fermée.', 'Ja, die Tür ist zu.', 'Ja, die Tür ist offen.'],
  ['everyday', 'Oui, il ne reste que du pain.', 'Ja, es ist nur noch Brot da.', 'Ja, es ist kein Brot mehr da.'],
  ['ellipsis', 'Non, moi non plus.', 'Nein, ich auch nicht.', 'Nein, ich schon.'],
  ['ellipsis', 'Oui. Pas lui.', 'Ja. Er nicht.', 'Ja. Er auch.'],
  ['ellipsis', 'Non, jamais seul.', 'Nein, nie allein.', 'Nein, immer allein.'],
  ['idiom', 'Oui, sans aucun doute.', 'Ja, ganz bestimmt.', 'Ja, vielleicht.'],
  ['idiom', 'Non, ce n’est pas la peine.', 'Nein, das kannst du dir sparen.', 'Nein, das lohnt sich.'],
  ['idiom', 'Oui, ça ne me dérange pas.', 'Ja, das ist für mich in Ordnung.', 'Ja, das stört mich.']
];

const contextual = [
  ['Oui, tout à l’heure.', 'Ja, vorhin.'],
  ['Non, pas la troisième.', 'Nein, nicht die dritte Tür.']
];

const rows = [];
function add(kind, original, de, expect) {
  const id = 'reply-' + String(rows.length + 1).padStart(2, '0');
  rows.push(Object.freeze({ id, language: 'fr', original, de, expect, kind }));
}
for (const [i, [kind, original, correct, incorrect]] of pairs.entries()) {
  assert.notEqual(correct, incorrect);
  const versions = [[correct, 'clear'], [incorrect, 'review']];
  if (i % 2) versions.reverse();
  for (const [de, expect] of versions) add(kind, original, de, expect);
}
for (const [original, de] of contextual) add('context', original, de, 'unknown');

export const examples = Object.freeze(rows);
export const referenceHash = '56af33268282c2627c352d68ab095caed7dd6e018e341b2a55b2ac720a4c1f69';
assert.equal(examples.length, 38);
assert.equal(new Set(examples.map(row => row.original)).size, 20);
assert.equal(new Set(examples.map(row => row.id)).size, examples.length);
assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'), referenceHash);
