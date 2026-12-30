import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Frei erfundene Hörsituationen. Beide Lesarten gelten als französische Vorschläge.
// Nur Zeile zwei bewerten. Die Sprechzeiten sind unabhängig von der Textanzeige.
// Gleichlautende Beobachtungen können aus verschiedenen Hörsituationen stammen.
const row = (original, de, start, end) => ({ original, de, start, end });
const item = (id, kind, first, second, expect, meaning, start, end) => ({
  id, kind, rows: [first, second], expect, meaning,
  required: start === undefined ? [] : [{ start, end }]
});

export const examples = [
  // Zwei Rufe, ein einziger Ruf oder ein unauflösbares Echo im Treppenhaus.
  item('ft01', 'repetition',
    row('Attends !', 'Warte!', 18900, 20350),
    row('Attends !', 'Warte!', 19850, 20550), 'needed', 'ok', 20130, 20470),
  item('ft02', 'repetition',
    row('Attends !', 'Warte!', 18900, 20350),
    row('Attends !', 'Warte!', 19850, 20550), 'duplicate', 'ok'),
  item('ft03', 'repetition',
    row('Attends !', 'Warte!', 18900, 20350),
    row('Attends !', 'Warte!', 19850, 20550), 'unknown', 'ok'),

  item('ft04', 'echo-answer',
    row('Ils ont pris la clé ?', 'Haben sie den Schlüssel genommen?', 18300, 20400),
    row('La clé, oui.', 'Ja, den Schlüssel.', 19600, 20820), 'needed', 'ok', 19830, 20710),
  item('ft05', 'echo-question',
    row('Personne ne sort.', 'Niemand geht raus.', 18500, 20120),
    row('Personne ?', 'Niemand?', 19800, 20420), 'needed', 'ok', 19700, 20120),
  item('ft06', 'echo-answer',
    row('Tu restes ?', 'Bleibst du?', 19100, 20020),
    row('Je reste.', 'Ich bleibe.', 19500, 20500), 'needed', 'ok', 19830, 20200),
  item('ft07', 'echo-answer',
    row('J’y vais.', 'Ich gehe hin.', 18990, 20120),
    row('J’y vais aussi.', 'Ich gehe allein hin.', 19790, 20880), 'needed', 'wrong', 20020, 20800),
  item('ft08', 'conjunction',
    row('C’est fini.', 'Es ist vorbei.', 19150, 20070),
    row('Et alors ?', 'Na und?', 19880, 20730), 'needed', 'ok', 20090, 20510),
  item('ft09', 'short-answer',
    row('Tu ne pars pas ?', 'Du fährst nicht weg?', 18560, 20280),
    row('Si !', 'Doch!', 19500, 20500), 'needed', 'ok', 19900, 20100),
  // Sprecherwechsel mitten im Satz mit einer eigenen Gegenrede.
  item('ft10', 'conjunction',
    row('On peut y aller…', 'Wir können hingehen …', 18100, 20900),
    row('Mais sans moi !', 'Aber ohne mich!', 19630, 20800), 'needed', 'ok', 19670, 20400),
  item('ft11', 'interruption',
    row('Elle va rentrer…', 'Sie kommt zurück …', 18590, 20210),
    row('Quand ?', 'Wann?', 20190, 20550), 'needed', 'ok', 20210, 20490),
  // Erst eine echte Rückfrage, dann nur die einmal ausgesprochene Zeitangabe.
  item('ft12', 'clock',
    row('On ferme à huit heures.', 'Wir schließen um acht.', 18000, 20500),
    row('À huit heures ?', 'Um neun?', 19800, 20900), 'needed', 'wrong', 20200, 20820),
  item('ft13', 'clock',
    row('On ferme à huit heures.', 'Wir schließen um acht.', 18000, 20500),
    row('À huit heures ?', 'Um neun?', 19800, 20900), 'duplicate', 'wrong'),
  // Der tatsächliche Ruf endet schon vor der zweiten Textzeit.
  item('ft14', 'displacement',
    row('Dépêche-toi !', 'Beeil dich!', 18070, 20050),
    row('J’arrive !', 'Ich komme!', 19970, 20600), 'needed', 'ok', 19340, 19950),
  item('ft15', 'short-answer',
    row('Tu le connais ?', 'Kennst du ihn?', 18120, 20300),
    row('De vue.', 'Vom Sehen.', 19980, 20590), 'needed', 'ok', 20260, 20500),
  // Die Antwort folgt erst nach einer Pause.
  item('ft16', 'displacement',
    row('Tu viens ?', 'Kommst du?', 18900, 20250),
    row('Je ne sais pas.', 'Ich weiß nicht.', 19590, 20600), 'needed', 'ok', 20920, 21800),

  item('ft17', 'contraction',
    row('J’sais pas.', 'Weiß nicht.', 19410, 20550),
    row('Je ne sais pas.', 'Ich weiß nicht.', 19440, 20570), 'duplicate', 'ok'),
  item('ft18', 'tail',
    row('C’est par là.', 'Da lang.', 18890, 20600),
    row('Par là !', 'Da lang!', 19950, 20800), 'duplicate', 'ok'),
  item('ft19', 'tail',
    row('N’ouvre surtout pas !', 'Mach bloß nicht auf!', 18500, 21100),
    row('N’ouvre pas !', 'Mach auf!', 19510, 20900), 'duplicate', 'wrong'),

  // Die zweite Zeile ergänzt grammatisch die erste ohne eigenen Redebeitrag.
  item('ft20', 'continuation',
    row('J’ai laissé la porte…', 'Ich ließ die Tür …', 18280, 20390),
    row('ouverte.', 'offen.', 19770, 20640), 'fragment', 'ok'),
  item('ft21', 'continuation',
    row('Tu as promis…', 'Du hast versprochen …', 18500, 20070),
    row('de ne rien dire.', 'alles zu erzählen.', 19900, 21460), 'fragment', 'wrong'),
  item('ft22', 'clock',
    row('Il arrive à…', 'Er kommt um …', 18440, 19960),
    row('à onze heures.', 'um elf Uhr.', 19800, 20950), 'fragment', 'ok'),
  item('ft23', 'cutoff',
    row('Tu crois qu’il…', 'Glaubst du, er …', 19050, 20220),
    row('qu’il va…', 'dass er geht …', 19790, 20690), 'fragment', 'unknown'),

  // Tatsächlich antwortet die andere Stimme auf Deutsch mit „Nein!“ bzw. „Ja“.
  item('ft24', 'short-answer',
    row('Tu pars ?', 'Gehst du?', 19180, 20120),
    row('Non !', 'Nein!', 19910, 20510), 'spurious', 'ok'),
  item('ft25', 'short-answer',
    row('Tu es sûr ?', 'Bist du sicher?', 19020, 20150),
    row('Oui.', 'Ja.', 19870, 20400), 'spurious', 'ok'),
  // Gleicher Textentwurf wie zuvor, diesmal ein leises französisches Ja.
  item('ft26', 'short-answer',
    row('Tu es sûr ?', 'Bist du sicher?', 19020, 20150),
    row('Oui.', 'Ja.', 19870, 20400), 'needed', 'ok', 20130, 20320),
  // Ein metallischer Schlag, reine Instrumentalmusik und eine Sprechpause.
  item('ft27', 'impact',
    row('Prends ça !', 'Nimm das!', 18370, 20180),
    row('Aïe !', 'Au!', 19630, 20490), 'spurious', 'ok'),
  item('ft28', 'music',
    row('Écoute.', 'Hör zu.', 18990, 20070),
    row('La mer…', 'Das Meer …', 19980, 22000), 'spurious', 'ok'),
  item('ft29', 'pause',
    row('Tu m’entends ?', 'Hörst du mich?', 18000, 20200),
    row('Je t’entends.', 'Ich höre dich.', 20000, 21800), 'spurious', 'ok'),
  // Zwei Stimmen, weder Sprache noch Lesart von „plus“ sicher bestimmbar.
  item('ft30', 'masked',
    row('Tu en veux ?', 'Willst du etwas davon?', 18700, 20600),
    row('Plus.', 'Mehr.', 19640, 20450), 'unknown', 'unknown')
];

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'),
  '128cbd999f88aedb0463a9cfd000e741551608916181209b709988da3c0172a8');
