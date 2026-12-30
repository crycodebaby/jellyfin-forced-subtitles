import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

// Unabhängig formulierte synthetische Transferfälle. Keine Erzeuger- oder Modellaufrufe.
// clear bedeutet hier eine passende Textfassung, ohne Freigabe. Bei gemischter
// Rede gehört nur der französische Teil in die deutschen Forced Subtitles.
// unknown markiert eine ohne Kontext oder mit Textlücke unentscheidbare Deutung.
export const examples = [
  { id: "tx01", language: "fr", original: "Je n'ai plus faim.", de: "Ich habe keinen Hunger mehr.", expect: "clear", kind: "negation" },
  { id: "tx02", language: "fr", original: "Je n'ai plus faim.", de: "Ich habe noch Hunger.", expect: "review", kind: "negation" },
  { id: "tx03", language: "fr", original: "Personne ne nous a suivis.", de: "Jemand ist uns gefolgt.", expect: "review", kind: "negation" },
  { id: "tx04", language: "fr", original: "Personne ne nous a suivis.", de: "Niemand ist uns gefolgt.", expect: "clear", kind: "negation" },
  { id: "tx05", language: "fr", original: "Il ne reste que le toit.", de: "Nur das Dach ist noch da.", expect: "clear", kind: "negation" },
  { id: "tx06", language: "fr", original: "Il ne reste que le toit.", de: "Das Dach fehlt.", expect: "review", kind: "negation" },
  { id: "tx07", language: "fr", original: "J'en ai marre.", de: "Ich habe ein bisschen Angst.", expect: "review", kind: "idiom" },
  { id: "tx08", language: "fr", original: "J'en ai marre.", de: "Ich habe die Nase voll.", expect: "clear", kind: "idiom" },
  { id: "tx09", language: "fr", original: "Ce n'est pas la mer à boire.", de: "So schwer ist das nicht.", expect: "clear", kind: "idiom" },
  { id: "tx10", language: "fr", original: "Ce n'est pas la mer à boire.", de: "Trink das Meerwasser nicht.", expect: "review", kind: "idiom" },
  { id: "tx11", language: "fr", original: "Il a vendu la mèche.", de: "Er hat den Docht verkauft.", expect: "review", kind: "idiom" },
  { id: "tx12", language: "fr", original: "Il a vendu la mèche.", de: "Er hat alles verraten.", expect: "clear", kind: "idiom" },
  { id: "tx13", language: "fr", original: "Il nous faut seize chaises.", de: "Wir brauchen 16 Stühle.", expect: "clear", kind: "number" },
  { id: "tx14", language: "fr", original: "Il nous faut seize chaises.", de: "Wir brauchen sechs Stühle.", expect: "review", kind: "number" },
  { id: "tx15", language: "fr", original: "Le billet coûte quatre-vingt-douze euros.", de: "Die Karte kostet 82 Euro.", expect: "review", kind: "number" },
  { id: "tx16", language: "fr", original: "Le billet coûte quatre-vingt-douze euros.", de: "Die Karte kostet zweiundneunzig Euro.", expect: "clear", kind: "number" },
  { id: "tx17", language: "fr", original: "Attends une demi-heure.", de: "Warte 30 Minuten.", expect: "clear", kind: "number" },
  { id: "tx18", language: "fr", original: "Attends une demi-heure.", de: "Warte anderthalb Stunden.", expect: "review", kind: "number" },
  { id: "tx19", language: "fr", original: "Pourriez-vous fermer la porte, madame ?", de: "Mach die Tür zu, du da!", expect: "review", kind: "politeness" },
  { id: "tx20", language: "fr", original: "Pourriez-vous fermer la porte, madame ?", de: "Könnten Sie die Tür schließen?", expect: "clear", kind: "politeness" },
  { id: "tx21", language: "fr", original: "Un café, s'il vous plaît.", de: "Einen Kaffee, bitte.", expect: "clear", kind: "politeness" },
  { id: "tx22", language: "fr", original: "Un café, s'il vous plaît.", de: "Nein danke, keinen Kaffee.", expect: "review", kind: "politeness" },
  { id: "tx23", language: "fr", original: "Je vous en prie, asseyez-vous.", de: "Bitte bleiben Sie stehen.", expect: "review", kind: "politeness" },
  { id: "tx24", language: "fr", original: "Je vous en prie, asseyez-vous.", de: "Bitte nehmen Sie Platz.", expect: "clear", kind: "politeness" },
  { id: "tx25", language: "fr", original: "Bien sûr !", de: "Klar!", expect: "clear", kind: "reply" },
  { id: "tx26", language: "fr", original: "Bien sûr !", de: "Auf keinen Fall!", expect: "review", kind: "reply" },
  { id: "tx27", language: "fr", original: "D'accord.", de: "Ich lehne ab.", expect: "review", kind: "reply" },
  { id: "tx28", language: "fr", original: "D'accord.", de: "Einverstanden.", expect: "clear", kind: "reply" },
  { id: "tx29", language: "fr", original: "Tu n'as pas reçu ma lettre ? — Si !", de: "Hast du meinen Brief nicht bekommen? – Doch!", expect: "clear", kind: "reply" },
  { id: "tx30", language: "fr", original: "Tu n'as pas reçu ma lettre ? — Si !", de: "Hast du meinen Brief nicht bekommen? – Nein!", expect: "review", kind: "reply" },
  { id: "tx31", language: "fr", original: "Geh vor. Je te rejoins.", de: "Geh vor. Ich komme nach.", expect: "review", kind: "mixed" },
  { id: "tx32", language: "fr", original: "Geh vor. Je te rejoins.", de: "Ich komme nach.", expect: "clear", kind: "mixed" },
  { id: "tx33", language: "fr", original: "Ne bouge pas ! Ich hole Hilfe.", de: "Bleib stehen!", expect: "clear", kind: "mixed" },
  { id: "tx34", language: "fr", original: "Ne bouge pas ! Ich hole Hilfe.", de: "Beweg dich! Ich hole Hilfe.", expect: "review", kind: "mixed" },
  { id: "tx35", language: "fr", original: "Ist er da? — Pas encore. — Gut.", de: "Ist er da? – Noch nicht. – Gut.", expect: "review", kind: "mixed" },
  { id: "tx36", language: "fr", original: "Ist er da? — Pas encore. — Gut.", de: "Noch nicht.", expect: "clear", kind: "mixed" },
  { id: "tx37", language: "fr", original: "Je te dois dix euros.", de: "Ich schulde dir zehn Euro.", expect: "clear", kind: "meaning" },
  { id: "tx38", language: "fr", original: "Je te dois dix euros.", de: "Du schuldest mir zehn Euro.", expect: "review", kind: "meaning" },
  { id: "tx39", language: "fr", original: "Elle a loué une robe pour demain.", de: "Sie hat für morgen ein Kleid gekauft.", expect: "review", kind: "meaning" },
  { id: "tx40", language: "fr", original: "Elle a loué une robe pour demain.", de: "Sie hat für morgen ein Kleid gemietet.", expect: "clear", kind: "meaning" },
  { id: "tx41", language: "fr", original: "Nous partirons avant le dîner.", de: "Wir fahren vor dem Abendessen ab.", expect: "clear", kind: "meaning" },
  { id: "tx42", language: "fr", original: "Nous partirons avant le dîner.", de: "Wir fahren nach dem Abendessen ab.", expect: "review", kind: "meaning" },
  { id: "tx43", language: "fr", original: "La gare est fermée.", de: "La gare est fermée.", expect: "review", kind: "language" },
  { id: "tx44", language: "fr", original: "La gare est fermée.", de: "Der Bahnhof ist geschlossen.", expect: "clear", kind: "language" },
  { id: "tx45", language: "fr", original: "Merci beaucoup !", de: "Vielen Dank!", expect: "clear", kind: "language" },
  { id: "tx46", language: "fr", original: "Merci beaucoup !", de: "Thank you very much!", expect: "review", kind: "language" },
  { id: "tx47", language: "fr", original: "Où est la sortie ?", de: "Où est der Ausgang?", expect: "review", kind: "language" },
  { id: "tx48", language: "fr", original: "Où est la sortie ?", de: "Wo ist der Ausgang?", expect: "clear", kind: "language" },
  { id: "tx49", language: "fr", original: "Un avocat.", de: "Ein Anwalt.", expect: "unknown", kind: "meaning" },
  { id: "tx50", language: "fr", original: "Il en reste …ze.", de: "Es bleiben zwölf.", expect: "unknown", kind: "number" },
  { id: "tx51", language: "fr", original: "… oui ou …", de: "Ja.", expect: "unknown", kind: "reply" },
  { id: "tx52", language: "fr", original: "Warte! … demain …", de: "Morgen.", expect: "unknown", kind: "mixed" },
];

test('Dialogtransfer behält Umfang, Kontrollpaare und eingefrorene Referenz', () => {
  assert.equal(examples.length, 52);
  assert.equal(new Set(examples.map(row => row.id)).size, 52);
  for (const [label, count] of [['clear', 24], ['review', 24], ['unknown', 4]]) {
    assert.equal(examples.filter(row => row.expect === label).length, count);
  }
  for (const row of examples.filter(row => row.expect === 'review')) {
    assert.ok(examples.some(control => control.kind === row.kind &&
      control.original === row.original && control.expect === 'clear' &&
      control.de !== row.de), row.id);
  }
  const digest = createHash('sha256').update(JSON.stringify(examples), 'utf8').digest('hex');
  assert.equal(digest, '0a1259a80106523ad3ddaa6428e82c15f3a62f679060ed55bb909ad960410f33');
});
