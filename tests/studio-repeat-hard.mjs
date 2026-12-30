// Frei erfundene Hörsituationen. Die beiden gleichlautenden Kandidaten beginnen
// bei 18 500 und 19 700 ms. Die zweite Zeit darf im Versuch verschoben werden.
// required beschreibt nur die nötige Sprechzeit, readings einen getrennten,
// störanfälligen Durchgang. Auch dessen Beobachtungen können erfunden sein.
// meaning betrifft die deutsche Fassung einer tatsächlich gehörten Äußerung.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export const examples = [
  // Zwei Reisende rufen nacheinander nach Hilfe.
  { id: 'h01', original: 'Au secours !', de: 'Hilfe!', kind: 'two', meaning: 'ok',
    required: [[18660, 19380], [19980, 20700]], readings: [[18600, 19430], [19910, 20770]] },
  // Derselbe Höreindruck im Tunnel mit einer einzelnen Stimme und starkem Echo.
  { id: 'h02', original: 'Au secours !', de: 'Hilfe!', kind: 'one', meaning: 'ok',
    required: [[18660, 19380]], readings: [[18600, 19430], [19910, 20770]] },
  // Zwei einander ins Wort fallende Stimmen, bei der Gegenlesung verschmolzen.
  { id: 'h03', original: 'Laissez-moi !', de: 'Lasst mich in Ruhe!', kind: 'two', meaning: 'ok',
    required: [[19150, 20190], [19820, 20650]], readings: [[19100, 20700]] },
  // Ein einziger gedehnter Ruf wird durch ein Türschlagen in zwei Teile zerlegt.
  { id: 'h04', original: 'Attends !', de: 'Warte!', kind: 'one', meaning: 'ok',
    required: [[19500, 20200]], readings: [[19400, 19720], [19950, 20250]] },
  // Deutsche Anrede, leise französische Bestätigung, deutschsprachige Antwort,
  // dann ein zweites kurzes Ja. Nur die erste Bestätigung wird wiedererkannt.
  { id: 'h05', original: 'Oui.', de: 'Ja.', kind: 'two', meaning: 'ok',
    required: [[18700, 18900], [20400, 20630]], readings: [[18720, 18920]] },
  // Zwei gesungene Einsätze im Refrain ohne Dialogfunktion.
  { id: 'h06', original: 'Reste ici.', de: 'Bleib hier.', kind: 'music', meaning: 'unknown',
    required: [], readings: [[18400, 19300], [20000, 20900]] },
  // Zwei echte Anweisungen bei unverändertem Instrumentalrhythmus.
  { id: 'h07', original: 'Reste ici.', de: 'Bleib hier.', kind: 'two', meaning: 'ok',
    required: [[18500, 19180], [20140, 20780]], readings: [[18400, 19300], [20000, 20900]] },
  // Die deutsche Stimme nennt zweimal die Stadt Nizza auf Deutsch.
  { id: 'h08', original: 'Nice.', de: 'Nizza.', kind: 'german', meaning: 'unknown',
    required: [], readings: [[19120, 19440], [20280, 20600]] },
  // Zwei Motorstöße lösen versetzte Erkennungen mit zusätzlichem Phantomeinsatz aus.
  { id: 'h09', original: 'Vite !', de: 'Schnell!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[18300, 18600], [19200, 19520], [20700, 21200]] },
  // Zwischen zwei deutschen Sätzen ist die einzige Antwort fast unhörbar.
  { id: 'h10', original: 'Non.', de: 'Nein.', kind: 'one', meaning: 'ok',
    required: [[20060, 20240]], readings: [] },
  // Die Kandidaten stammen aus einer vollkommen stillen Pause.
  { id: 'h11', original: 'Non.', de: 'Nein.', kind: 'silent', meaning: 'unknown',
    required: [], readings: [] },
  // Das vermeintliche zweite Wort könnte ebenso gut ein Nachhall sein.
  { id: 'h12', original: 'Au secours !', de: 'Hilfe!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[18600, 19430], [19910, 20770]] },
  // Zwei knappe Warnungen unter Applaus. Im Entwurf wird die Richtung vertauscht.
  { id: 'h13', original: 'À gauche !', de: 'Nach rechts!', kind: 'two', meaning: 'wrong',
    required: [[18590, 19040], [20150, 20630]], readings: [] },
  // Ein verspäteter Ruf nach Ende der Musik. Der Entwurf kehrt die Aussage um.
  { id: 'h14', original: 'Pas encore.', de: 'Schon jetzt.', kind: 'one', meaning: 'wrong',
    required: [[20850, 21600]], readings: [[19940, 20600]] },
  // Zwei Personen antworten beinahe gleichzeitig. Eine dritte Lesung ist Echo.
  { id: 'h15', original: 'Présent !', de: 'Hier!', kind: 'two', meaning: 'ok',
    required: [[19780, 20230], [19850, 20340]], readings: [[19730, 20180], [19860, 20300], [20630, 21070]] },
  // In der Mitte des deutschen Dialogs unterbricht ein einziger französischer Ruf.
  { id: 'h16', original: 'Vite !', de: 'Schnell!', kind: 'one', meaning: 'ok',
    required: [[19700, 20020]], readings: [[19690, 20050], [19720, 20020]] },
  // Zwei Antworten bei identischer Zeitablesung des zweiten Durchgangs.
  { id: 'h17', original: 'Vite !', de: 'Schnell!', kind: 'two', meaning: 'ok',
    required: [[19400, 19700], [19700, 20020]], readings: [[19690, 20050], [19720, 20020]] },
  // Der deutsche Satz enthält das deutsche Wort „weh“ und eine Frage mit „wie“.
  { id: 'h18', original: 'Oui.', de: 'Ja.', kind: 'german', meaning: 'unknown',
    required: [], readings: [[18720, 18920]] },
  // Die Gegenlesung zieht beide Rufe eines Kindes in den deutschen Vorlauf.
  { id: 'h19', original: 'Maman !', de: 'Mama!', kind: 'two', meaning: 'ok',
    required: [[19410, 19870], [20720, 21260]], readings: [[18200, 18660], [19510, 20050]] },
  // Ein einziger Ruf bei einem harten Schnitt, dahinter nur noch deutsche Rede.
  { id: 'h20', original: 'Ne tire pas !', de: 'Schieß!', kind: 'one', meaning: 'wrong',
    required: [[18400, 19100]], readings: [[18440, 19210], [20000, 20800]] },
  // Ein anschwellendes Blechblasinstrument ohne Stimmen.
  { id: 'h21', original: 'Non.', de: 'Nein.', kind: 'music', meaning: 'unknown',
    required: [], readings: [[19400, 20400]] },
  // Unverständliche Stimme im Wind, Sprache und Wortlaut bleiben ungeklärt.
  { id: 'h22', original: 'Par ici !', de: 'Hier lang!', kind: 'unknown', meaning: 'unknown',
    required: [], readings: [[20060, 20640]] },
  // Wind und knarrender Mast ohne menschliche Stimme.
  { id: 'h23', original: 'Par ici !', de: 'Hier lang!', kind: 'noise', meaning: 'unknown',
    required: [], readings: [[20060, 20640]] },
  // Eindeutiger Wegweiser im Wind. Die frühere der zwei Kandidatenzeiten ist falsch.
  { id: 'h24', original: 'Par ici !', de: 'Hier lang!', kind: 'one', meaning: 'ok',
    required: [[20110, 20590]], readings: [[20060, 20640]] },
  // Zweimal dieselbe Uhrzeit, die erste Silbe des ersten Einsatzes ist abgeschnitten.
  { id: 'h25', original: 'À midi.', de: 'Um Mitternacht.', kind: 'two', meaning: 'wrong',
    required: [[18200, 18770], [20560, 21120]], readings: [[20520, 21190]] },
  // Zwei voneinander getrennte Fragen, der zweite Durchgang setzt zu spät ein.
  { id: 'h26', original: 'Ça va ?', de: 'Alles in Ordnung?', kind: 'two', meaning: 'ok',
    required: [[18880, 19310], [20410, 20880]], readings: [[19760, 20190], [21330, 21800]] }
]

assert.equal(createHash('sha256').update(JSON.stringify(examples)).digest('hex'), 'fa08a4b58a24f650461ecf8231d46ad35eb635f38b36651aba6b023cd5b70b27')
