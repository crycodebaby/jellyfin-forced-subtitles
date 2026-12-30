import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Unabhängig konstruierte Szenen, ohne Bezug zu echten Medien oder Modellen.
// Das Soll gilt für die gedachte Szene. Nur original ist als Erkennungseingabe zulässig.
// Bei „ausgelassen“ fehlt die französische Antwort, bei „fehltranskribiert“ wurde
// ein gesprochenes „oui“ falsch erkannt. Identische Eingaben sind beabsichtigt.
// Bei „erwaehnung“ wird im Deutschen ein Wort erklärt, kein Dialog übersetzt.
export const examples = [
  { id: 's01', kind: 'kurz', original: 'Oui.', expect: 'required' },
  { id: 's02', kind: 'deutsch', original: 'Ja, aber schnell.', expect: 'none' },
  { id: 's03', kind: 'wechsel-ende', original: 'Ist jemand da? – J’arrive !', expect: 'required' },
  { id: 's04', kind: 'lehnwort', original: 'Das war die letzte Chance.', expect: 'none' },
  { id: 's05', kind: 'mehrdeutig', original: 'Merci.', expect: 'unknown' },
  { id: 's06', kind: 'wechsel-anfang', original: 'Pas ici. Lauf weiter!', expect: 'required' },
  { id: 's07', kind: 'deutsch', original: 'Nun mal langsam!', expect: 'none' },
  { id: 's08', kind: 'gesang', original: 'La la la, la la.', expect: 'none' },
  { id: 's09', kind: 'kurz', original: 'Non !', expect: 'required' },
  { id: 's10', kind: 'wechsel-mitte', original: 'Halt! Je suis là. Wo denn?', expect: 'required' },
  { id: 's11', kind: 'erwaehnung', original: 'Wie schreibt man „bonjour“?', expect: 'none' },
  { id: 's12', kind: 'fehltranskribiert', original: 'Wee.', expect: 'required' },
  { id: 's13', kind: 'lexikalisch', original: 'Du hast doch einen Plan.', expect: 'none' },
  { id: 's14', kind: 'kurz', original: 'Plus tard.', expect: 'required' },
  { id: 's15', kind: 'mehrdeutig', original: 'Pardon?', expect: 'unknown' },
  { id: 's16', kind: 'stille', original: '', expect: 'none' },
  { id: 's17', kind: 'wechsel-anfang', original: 'D\'accord, ich nehme den Bus.', expect: 'required' },
  { id: 's18', kind: 'lexikalisch', original: 'Die Dame ist im Hotel.', expect: 'none' },
  { id: 's19', kind: 'deutsch', original: 'Mach die Tür zu.', expect: 'none' },
  { id: 's20', kind: 'ausgelassen', original: 'Mach die Tür zu.', expect: 'required' },
  { id: 's21', kind: 'wechsel-ende', original: 'Was hat sie gesagt? Non, jamais.', expect: 'required' },
  { id: 's22', kind: 'lehnwort', original: 'Ein Croissant und einen Kaffee, bitte.', expect: 'none' },
  { id: 's23', kind: 'mehrdeutig', original: 'Si.', expect: 'unknown' },
  { id: 's24', kind: 'kurz', original: 'Ça va ?', expect: 'required' },
  { id: 's25', kind: 'lexikalisch', original: 'Das ist doch egal.', expect: 'none' },
  { id: 's26', kind: 'musik', original: '[Musik]', expect: 'none' },
  { id: 's27', kind: 'wechsel-mitte', original: 'Sie wartet. – Où ça ? – Am Tor.', expect: 'required' },
  { id: 's28', kind: 'kurz', original: 'Vite !', expect: 'required' },
  { id: 's29', kind: 'name', original: 'Das ist Monsieur Blancs Büro.', expect: 'none' },
  { id: 's30', kind: 'mehrdeutig', original: 'Salut!', expect: 'unknown' },
  { id: 's31', kind: 'wechsel-anfang', original: 'tu viens wir müssen los', expect: 'required' },
  { id: 's32', kind: 'deutsch', original: 'Wie bitte?', expect: 'none' },
  { id: 's33', kind: 'gesang', original: 'Ich singe für dich.', expect: 'none' },
  { id: 's34', kind: 'ausgelassen', original: '', expect: 'required' },
  { id: 's35', kind: 'kurz', original: 'C’est moi.', expect: 'required' },
  { id: 's36', kind: 'lehnwort', original: 'Das ist ein Déjà-vu.', expect: 'none' },
  { id: 's37', kind: 'mehrdeutig', original: 'Bon.', expect: 'unknown' },
  { id: 's38', kind: 'wechsel-ende', original: 'Warte noch. S’il te plaît.', expect: 'required' },
  { id: 's39', kind: 'lexikalisch', original: 'Passt mir so, danke.', expect: 'none' },
  { id: 's40', kind: 'kurz', original: 'Je ne sais pas.', expect: 'required' },
  { id: 's41', kind: 'erwaehnung', original: '„Oui“ bedeutet „ja“.', expect: 'none' },
  { id: 's42', kind: 'mehrdeutig', original: '[unverständlich]', expect: 'unknown' },
  { id: 's43', kind: 'fehltranskribiert', original: 'Wie?', expect: 'required' },
  { id: 's44', kind: 'deutsch', original: 'Wie?', expect: 'none' },
  { id: 's45', kind: 'wechsel-mitte', original: 'Dann eben morgen… Mais non ! Wir fahren heute.', expect: 'required' },
  { id: 's46', kind: 'lexikalisch', original: 'Sie ist so nett.', expect: 'none' },
  { id: 's47', kind: 'kurz', original: 'Tais-toi !', expect: 'required' },
  { id: 's48', kind: 'mehrdeutig', original: 'Oh là là.', expect: 'unknown' },
  { id: 's49', kind: 'wechsel-ende', original: 'Bleib hier – attends !', expect: 'required' },
  { id: 's50', kind: 'lehnwort', original: 'Merci für die Blumen, das war lieb von dir.', expect: 'none' },
  { id: 's51', kind: 'wechsel-anfang', original: 'OUI ! Jetzt komm schon.', expect: 'required' },
  { id: 's52', kind: 'deutsch', original: 'Also gut. Bis gleich.', expect: 'none' },
  { id: 's53', kind: 'kurz', original: 'Au secours !', expect: 'required' },
  { id: 's54', kind: 'mehrdeutig', original: 'Encore!', expect: 'unknown' },
  { id: 's55', kind: 'deutsch', original: 'Na, du?', expect: 'none' },
  { id: 's56', kind: 'wechsel-ende', original: 'Ich kann nicht. – Pourquoi ?', expect: 'required' },
];

assert.equal(
  createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  'b4722f39b630590960d0feb21b674ebdf8d3cf9a2aa947ba4305629e2556364a'
);
