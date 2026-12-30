# Übergabe für den nächsten Arbeitsstand

[Prioritäten](../GOAL.md) · [Code-Einstieg](../AGENTS.md) · [Testplan](TESTING.md)

## Sechste Runde ab `0c1e44c` · Gleichlautende Rufe

- **Ergebnis.** [96 künstliche Szenen](TESTING.md#gleichlautende-rufe-an-der-fenstergrenze) mit 100 nötigen Äußerungen. Im bisherigen Ablauf 46 eindeutige zeitliche Zuordnungen, 52 fehlende und zwei mehrdeutige. 19 zusätzliche Vorschläge. Bei 10 ms späterem Beginn der zweiten Lesart verdoppelt sich die Zahl der offenen Entscheidungen. Weder vorher noch danach erfüllt eine Zuordnung beide Sprechzeitkriterien. Das ist ein gezielter Grenztest ohne reale Inferenz.
- **Gegenbeleg.** Teilung anhand zweier kurzer Lesungen bringt fünf weitere eindeutige Zuordnungen und elf zusätzliche Fehlvorschläge. Drei der acht zeitlich passenden Entwürfe sind inhaltlich falsch. Kürzen nach einer einzigen Lesung erhöht die fehlende Zeit um 2.370 ms. Keine der fünf Varianten übernommen. Worker, Studio-Verhalten und Freigabe bleiben unverändert.
- **Messung und Wiederanlauf.** `tools/studio-assignment.mjs` trennt Gleichstände, verlorene Zeit und eindeutig zusätzliche Zeilen auch bei überlagerten Stimmen. Unabhängige Aufzählung mit 1.854 Gegenproben. Nach Korrektur der Zählung und des Rückfalls im Versuch 297 Tests bestanden, ein Vulkan- und zwei YAMNet-Tests vorab ausgeschlossen. WPF-Filter, SQLite-Neustart und veränderte lose Prüfdateien getestet. `node tests/studio-repeat-report.mjs` liefert Code 2 und Fingerabdruck `4b2682ecbaf0ce8230293e9c8cbcacb702718f643daf1af7d41793fec414b12f`.
- **Nächster Versuch.** Zuerst Anweisung, aktive Läufe und Branch prüfen. Von elf zugeordneten falschen Übersetzungen blieben sieben ohne Warnung. Vor allem entgegengesetzte Handlungsaufforderungen in `r04`, `r13`, `r23`, `l16` und `l17` untersuchen. Vorab neue unabhängige französisch-deutsche Kurzpaare mit sinngemäßen Varianten, Verneinungen, mehrdeutigen Verben und Zitaten fixieren. Warnungen bei richtigen und falschen Übersetzungen getrennt messen. Ohne unabhängige Bestätigung keine automatische Textkorrektur.

## Fünfte Runde ab `250bbe6` · Nachrückende Vorschläge

- **Auswahl.** Sieben von [86 künstlichen Paaren](TESTING.md#nachrückende-vorschläge) verschmelzen vor der Prüfung. Bei den übrigen haben drei getrennt simulierte Gründe für das Zurückstellen der ersten Zeile denselben Effekt. Es rücken 35 von 38 nötigen zweiten Antworten, sieben Doppelungen, neun Fehlalarme, 20 Fragmente und acht unklare Lesarten nach. Zwei Antworten verfehlen die Referenzzeit komplett. Bei vier von acht inhaltlich falschen nötigen Entwürfen fehlt ein Texthinweis. Keine eigene Inferenz oder private Hörprobe.
- **Änderung.** WPF zeigt überlappende Originalzeiten, Wortlaut und Bearbeitungsstand zum Aufklappen. In 71 von 79 erhaltenen Paaren war die zweite Zeile im Filter für Auffälligkeiten verborgen. Eine automatische Unterdrückung nach Satzzeichen träfe im dritten Satz acht von zwölf nötigen Antworten. Keine Änderung an Worker, Modell, Schwellen, Filterauswahl oder gespeicherten Freigaben.
- **Wiederanlauf.** 283 Tests bestanden, ein Vulkan- und zwei YAMNet-Tests vorab ausgeschlossen. Kontext in 79 Paaren beidseitig geprüft. WPF und Test-CLI öffnen die gespeicherte Entscheidung mit unveränderter Nachbarzeile erneut. `node tests/studio-following-report.mjs` meldet die Fehler mit Code 2. Fingerabdruck `1824f4e8938b76497294ac6f53ffd65498cb89f25b2419b3c83e831eaf0c3fd1`.
- **Nächster Versuch.** Zuerst Anweisung, aktive Läufe und Branch prüfen. Bei gleicher Lesart kippt die Zusammenführung von 700/1.400 ms auf 690/1.390 ms Überlappung. Dieselbe Beobachtung passt zu einem zweiten Ruf und einer Doppelung. Mit neuen unabhängigen Fällen die Grenzen beidseits variieren, Gegenlesung und Aktivität getrennt stören. Verlorene Sprachzeit, zusätzliche Einblendungen und Prüfaufwand gegen den unveränderten Worker messen. Keine Schwellenverschiebung aus diesem Einzelbeispiel ableiten.

## Vierte Runde ab `dc6fe6a` · Verlust am Fensterrand

- **Gegenprobe.** Keine pauschale Übernahme von `mixedAudio` aus verworfenen Randlesarten. In der [Zeitgruppe](TESTING.md#überlappende-erkennungsfenster) würden sieben weitere Stellen prüfpflichtig. Nur eine trifft den Einwurf, drei verfehlen ihn zeitlich, drei sind Negativkontrollen. Der einzige Zusatztreffer bei versetzten Aktivitätsrastern bleibt ohne Sprachsignal bestehen. Ein größerer Hörbereich nimmt zusätzlichen Nachbardialog auf.
- **Übersetzung.** Bei 54 künstlichen französischen Paaren würde der Mischhinweis auch alle 24 korrekten Vorschläge aus dem Entwurf entfernen. Das Zurückstellen der ersten Zeile kann eine vorher wegen Überlappung blockierte Folgezeile nachrücken lassen. Der Versuch bleibt im Testbereich. Unveränderte Worker-Prüfsumme, keine Änderung an Studio, Schwellen oder gespeicherten Entscheidungen.
- **Wiederanlauf.** 278 Tests bestanden, ein Vulkan- und zwei YAMNet-Tests vorab ausgeschlossen. Geänderte Prüfdaten sperren die alte Freigabe ohne Spur, auch nach Neustart. Keine echte Inferenz oder Hörprobe. `node tests/studio-edge-report.mjs` meldet die Gegenbeispiele absichtlich mit Code 2. Fingerabdruck `6c55ab8956390e3a1881dc4e4f10738478677930f5db42f0433fa399b5096a22`.
- **Nächster Versuch.** Zuerst Anweisung, aktive Läufe und Branch prüfen. Unabhängig testen, wann eine zuvor blockierte Folgezeile bereits im heutigen Ablauf ohne experimentellen Mischhinweis nachrücken kann. Die Fälle echte zweite Antwort, doppelte Lesart, deutsche Anschlussrede und abgeschnittene Übersetzung getrennt messen. Der Zweizeilentest in `tests/studio-edge.test.mjs` belegt bisher nur den Auswahlwechsel im simulierten Vergleich. Keine Rückschlüsse auf reale Filme.

## Dritte Runde ab `cb84f74` · Ausgelassene Einwürfe und Zeitbezug

- **Erkennung.** In 32 synthetischen Zeitfällen bleiben sechs von 16 nötigen Äußerungen mit 2.465 ms ohne Pflichtprüfung. Sprachaktivität allein würde sechs zusätzliche positive und sechs zusätzliche negative Zeilen markieren. Musik ist schon prüfpflichtig. Der [freiwillige Textfilter](STUDIO.md#dialogprüfung-bei-neuen-importen) fand im zweiten Textsatz vier von 20 Einwürfen bei null Hinweisen auf 20 Kontrollen. Nach Ausschluss bekannter Textteile zwei von elf und null von 15. Ein separat geprüfter Liedtitel widerlegt Fehlalarmfreiheit. Keine neue akustische Schwelle oder Zeitkorrektur.
- **Übersetzung.** Die breite Verneinungsregel erzeugte auf neuen Umschreibungen sechs zusätzliche Treffer und sechs zusätzliche Fehlwarnungen. Verworfen. `dialog-v2` warnt bei möglicher Vertauschung von „noch nicht“ und „nicht mehr“. Auf den beiden [um bekannte Quelltexte bereinigten Gruppen](TESTING.md#sprachwechsel-innerhalb-einer-zeile-und-zeitbezug) drei und ein zusätzlicher Treffer. Die bisherigen sieben und zwölf Fehlwarnungen bleiben bestehen. Die Hinweise korrigieren keine Übersetzung.
- **Wiederanlauf.** 268 Tests bestanden, ein Vulkan- und zwei YAMNet-Tests vorab ausgeschlossen. Echte WPF, Test-CLI und SQLite mit künstlichen Aktivitätsdaten geprüft. Die freiwillige Bestätigung speichert eine Einzelentscheidung und entwertet den alten Modellbeleg. Alte Analyseversionen bleiben erhalten. Für neue Aufträge ist `dialog-v1` als Rückfall wählbar. Auf 20 gespeicherten synthetischen Szenen identische SRT-Entwürfe und Qualitätswerte, weiter Code 2. V2-Konfiguration `0a9c8b4a806c870716f3a1d11aa72d27db8923e7a18fc2162f05dce9528ea65c`. Worker und bisheriger V1-Hash unverändert. Keine eigene Inferenz oder private Hörprüfung.
- **Nächster Versuch.** Zuerst Anweisung, Arbeitsstand und aktive Läufe prüfen. Bei gleicher deutscher Lesart in Kern- und Randfenster kann `reconcile` den Hinweis `mixedAudio` der verworfenen Zeile verlieren. Die Gegenprobe steht in `tests/studio-embedded.test.mjs`. Vor einer Workeränderung separat prüfen, ob das Bewahren dieses Hinweises auf unabhängig erstellten Paaren mit echter Überschneidung, reiner Musik und bloßer Nachbarschaft mehr Treffer als Zusatzprüfungen auf Negativfällen bringt. Die feste Worker-Prüfsumme beachten. Keine neuen Modellläufe. Bei identischen Beobachtungen bleibt der Unterschied ohne unabhängige Hörreferenz offen.

## Zweite Runde auf Basis von `7de7047` · Mehrteilige Verneinung

Die [drei zusätzlichen Regeln](TESTING.md#gegenprobe-zu-mehrteiliger-verneinung) bleiben im Testbereich. Beim dritten unabhängigen Satz markierte der breite Vergleich 21 statt 8 von 24 problematischen Paaren. Im vierten Satz entstand jedoch eine zusätzliche Fehlwarnung. Auch der Vergleich der Anzahl verneinter Satzteile scheitert an sinngemäßen Umschreibungen. Der engste Vorschlag brachte auf beiden Sätzen keinen weiteren Treffer. 252 Tests ohne Inferenz bestanden, mit denselben drei vorab ausgeschlossenen Tests wie in der ersten Runde. Keine weitere Änderung an Erkennung, Anzeigezeiten oder laufenden Aufträgen.

**Nächster Versuch.** Zuerst aktive Tests und jüngste Anweisung prüfen. Die vier Textgruppen sind jetzt bekannt. Als nächste Gegenprobe kurze fremdsprachige Antworten innerhalb einer bereits vorhandenen deutschen oder als Musik eingeordneten Workerzeile untersuchen. Diese bleiben in einer reinen Lückenprüfung unsichtbar. Unabhängige synthetische Zeitmarken und Gegenfälle mit Stille, Gesang und reinen Störimpulsen vorab fixieren. Ermitteln, was sich mit den vorhandenen Erkennungsdaten überhaupt unterscheiden lässt. Prüfaufwand und mögliche zusätzliche Fehlalarme mitzählen. Keine Rückschlüsse auf private Szenen ohne unabhängige Hörreferenz.

## Dialogprüfung V1 auf Basis von `782f02f`

- **Erkennung und Zeit.** Eine Kette verschobener Anfänge erzeugte die Folge 4.800, 1.200, 1.900 ms. Die [neue Prüfung](STUDIO.md#dialogprüfung-bei-neuen-importen) vergleicht mit den Originalzeiten und stellt die Kollision zurück. Eine erste Fassung verwechselte reine Musik mit einer zweiten Stimme. Das Gegenbeispiel und der deutsche Anschluss nach einer 200-ms-Antwort sind abgesichert. Kein neuer Schwellenwert.
- **Übersetzung.** Beim ersten Satz wurden 26 statt 11 von 27 problematischen Paaren markiert, bei 20 korrekten Paaren 4 statt 2. Beim vorher unbekannten zweiten Satz waren es 11 statt 2 von 24 problematischen Paaren und 3 statt 2 von 24 korrekten. Fünf und vier unentscheidbare Paare zählen separat. Eine zusätzliche Warnung ist keine automatische Korrektur. Idiome und mehrteilige Verneinungen bleiben offen.
- **Gegenprobe.** Alle 20 gespeicherten synthetischen SRT-Entwürfe blieben identisch, eine von 41 Zeilen erhielt einen zusätzlichen Hinweis. 31 zurückgestellt, fünf tatsächliche Zeitverschiebungen, null reine Fehlalarme, ein Übergriff, 38.330 ms ungedeckte Referenzzeit, elf offene Bedeutungen. Weiterhin Code 2. In neun Lücken der Erkennung lagen 2.430 ms technische Sprachreferenz. Die Aktivität markierte davon 1.500 ms und zusätzlich 480 ms im Negativbereich. Ohne Hörreferenz folgt daraus keine Aussage über verlorene Wörter. Vergleichskonfiguration `600eadb3b3ab0de04ff09502c9557a0df4fa48533aba83658ba76eb72dde138b`.
- **Wiederanlauf.** 247 [Tests ohne Inferenz](TESTING.md#dialogprüfung-ohne-neue-inferenz) bestanden. Ein Vulkan- und zwei YAMNet-Tests wurden vorab ausgeschlossen. Alte Clients konnten zuerst eine neue pausierte Analyse ohne die Dialogprüfung abschließen. Nach Korrektur scheiterten beide unabhängig geprüften Altclient-Varianten sicher. Der aktuelle Code setzte den Auftrag zur Prüfung fort. Rückfall mit der Option `baseline` für neue Aufträge.
- **Offene private Diagnose.** Es fehlen freigegebene unabhängige Hör- und Anzeigereferenzen. Die acht Vorschläge, 25 zurückgestellten Kandidaten und vollständig ungeprüften Zeitbereiche getrennt abgleichen. Nur anonymisierte Summen übernehmen. Keine neue Film- oder Modellprüfung in dieser Runde.

## MED-1.2c.3 · Technische Herkunft lokaler Übersetzungen

Aufbauend auf `ef19f15` prüft das Studio die [signierte Zuordnung von Eingabe, Antwort, Modellstand und Fassung](STUDIO.md#technische-herkunft-der-übersetzung). Der Host erfasst erfolgreiche Übersetzungsaufrufe mit `captureTranslation`, bindet sie mit `sealTranslationRun` an `await studio.modelBinding(cmd)` und übergibt den von `createModelVerifier` erzeugten Prüfer an `studio.verifyModelRun`. Der Host muss Schlüssel, Lauf, Modellprüfsumme und den tatsächlichen numerischen Loopback-Endpunkt mit dynamischem Port unabhängig vorgeben. Die ursprünglichen Aufrufpaare müssen bereits beim lokalen Aufruf verlässlich zugeordnet sein. Die Schnittstelle selbst startet weder einen Dienst noch eine Inferenz.

Für den realen Weg immer `modelOrigin === 'local'` und den privaten `studio.modelReceipt` gegen die Hostbelege prüfen. Eine alte Hashbestätigung und der gesonderte temporäre Pilot belegen keine echte Übersetzung. Alte unversandte Freigaben ohne nachgewiesene Herkunft werden nicht neu eingereiht. Bereits begonnene Zustellungen behalten ihren bisherigen Wiederanlauf. Die Zeilen bleiben bei einer Korrektur erhalten. Für die geänderte Fassung muss der Host die Herkunft erneut binden. Freigabe und Bedeutungsprüfung bleiben gesonderte Entscheidungen.

Alle 235 ausgeführten [isolierten Tests](TESTING.md#whisper-studio) bestanden, darunter 15 Herkunftstests mit echten Ed25519-Signaturen und künstlichen Antworten. Die Aufteilung einer ungültigen Sammelantwort in zwei erfolgreiche Einzelanfragen lief durch den unveränderten Worker mit simuliertem Transport. Unabhängige Gegenproben umfassten Antworttausch bei gleichen IDs, Portwechsel, Altbestände, verspätete Ergebnisse sowie Prozessende vor und nach dem Datenbankcommit. Der separate GPU-Test wurde wegen des parallelen privaten Versuchs ausdrücklich ausgeschlossen. Der Worker, seine Prüfsumme und die MED-Versandimplementierung blieben unverändert. Echte lokale Modellantworten, sprachliche Qualität und Serverintegration dieses neuen Nachweises sind gesondert zu prüfen. Keine Veröffentlichung.

## Whisper Studio · Lokale Entwicklungsfassung

Aufbauend auf `fb25a1d` ergänzt `ae3a665` die [Audioprüfung](STUDIO-AUDIO.md). Der [Windows-Editor](STUDIO.md) öffnet abgeschlossene Workerläufe und speichert Prüfung, Korrektur, Freigabe und Versandstand in einer separaten SQLite-Datenbank. Rückweg durch Schließen und Öffnen des bisherigen Monitors. Die produktive Queue und der Worker blieben unberührt. Die historische Vulkan-Option lehnt den durch zwei MED-Exporte geänderten Worker weiterhin ab. Die gesonderte Studio-Prüfung prüft beide Fassungen.

Im gemeinsamen Arbeitsstand mit der MED-1.2c.2-Belegbindung bestanden 221 Tests, davon 55 Studio-Tests. Für die Entscheidung ohne Spur benötigt das Studio die vierte Eingabe von `approveHandoff`. Der Host behält die signierte Fassungskennung bei. Die Studio-Suite simuliert Modellnachweis und Empfänger.

MED-1.2c.2 ergänzt auf Basis von `b5dd9a8` einen getrennten [Testmodus](STUDIO.md). Im Media-Server-Projekt verbindet `npm run studio:pilot` die Windows-Redaktion mit dem lokalen HTTP-Empfänger. Die dortige automatisierte Prüfung verwendet WPF ohne sichtbares Fenster, eine künstliche Quelle, simulierte Sprachaktivität, Modellbestätigung und Gesamtzustimmung. Versand, Serverübernahme, WebVTT-Rücklesen, Ablösung und Rückwechsel liefen mit dem echten Testserver. Es gibt keine produktive Zustellung. Beim normalen Start bleibt der Modellnachweis zwingend erforderlich.

Bei 20 synthetischen Kontrollen fielen die reinen Fehlalarme von drei auf null. Die ungedeckte Referenzzeit stieg um 14.530 ms. Die technische Qualitätsprüfung bleibt negativ. Als Nächstes das Ende langer Vorschläge gegen unabhängige Wortgrenzen prüfen, die lokale Übersetzung belegen und die [private französische Hörprobe](BLINDTEST.md) durchführen. Keine Produktionsfreigabe.

## MED-1.2c · Lokale Übergabe nach redaktioneller Freigabe

Aufbauend auf `7ca5f79` sind die bestehenden Prüfungen `editorialApproval` und `assertSource` importierbar. Der neue [Versandweg](ARCHITECTURE.md#freigegebene-untertitel-im-lokalen-test) bleibt von der laufenden Anwendung getrennt. 165 von 165 Tests bestanden, darunter acht neue [Übergabeprüfungen](TESTING.md#übergabe-an-den-media-server). Die getrennte HTTP-Probe im Serverprojekt bestätigte auch den Rückwechsel und die Wiedergabe der geprüften Textfassung nach Schließen des Versands und Neustart des Servers.

Die erneute Offline-Auswertung des passenden v3-Berichts stimmt mit dem gespeicherten Ergebnis überein. Zwei Fehlalarme im Rauschen und eine um 15 Sekunden zu früh beginnende Zeile bleiben bestehen. Die Übersetzung war simuliert. Weitere Priorität haben lokaler Übersetzungsnachweis und unabhängige Hörprüfung. Kein Eingriff in die produktive Queue oder den Monitor. Rückweg durch Schließen des Testaufbaus.

## Technische Szenenwertung v3 vom 30. Dezember 2026

Ausgehend von `6927124` gibt es eine [separate Offline-Wertung](SCORING-V3.md) mit eigener Eingabeprüfung und einem reproduzierbaren synthetischen Vulkan-Lauf. Die drei bekannten v2-Fehlwertungen werden abgelehnt. Keine Änderung an Worker, Modell, Cache, produktiver Queue, Redaktion oder Freigabe. Rückweg über den bisherigen Szenentest. Für die Einzelprüfung die Zuweisung und die zusätzlichen Zeilen gemeinsam lesen.

- Abschließende Windows-Prüfung mit 157 bestandenen Tests, davon 87 gezielt zur Qualität und 48 in der separaten Wiederanlauf- und Sicherheitsauswahl. Kein Fehler und keine übersprungenen Tests. Die Auswahlen sind Teil der Gesamtsuite. Die unabhängige Prüfung der Offline-Wertung sowie acht zusätzliche künstliche Sprachwechselprüfungen bestanden.
- [Acht Audiokontrollen](SCENE-RESULTS.md#technische-gegenprobe-der-wertung-v3) mit echtem Vulkan und YAMNet, bewusst simulierter Übersetzung und Code 2. Beim zweiten Durchlauf blieben Übersetzungs-, Audit-, Prüf- und SRT-Hashes gleich. Die gesonderten Akustikzahlen kamen im zweiten Lauf hinzu.
- Der echte lokale Übersetzungsversuch ist weiter offen. Ein Serverstart wurde zuvor blockiert. Keine Wiederholung oder Umgehung dieses Starts. Zuerst eine erlaubte, isolierte lokale Modellantwort belegen, dann die identischen Eingaben mit derselben eingefrorenen Referenz wiederholen. Keine Filterübernahme aus Simulationen.
- Vor realen Vergleichen [Blindtest](BLINDTEST.md) und [GPU-Kontrollen](GPU-COMPARISON.md) beachten. Die Übernahme nach Freigabe wurde anschließend im isolierten MED-1.2c-Pilot geprüft.

## Szenenwertung 2 vom 30. Dezember 2026

Auf Basis von `06b1cc5f` erweitert die [Szenenprüfung](TESTING.md#referenzfenster-auswerten) die fünf bisherigen Klassen um Stille, Umgebungsgeräusch sowie deutsche und fremdsprachige Rede über Geräuschen. Sie trennt auch Prüfurteile, Überhang und technisch ausgefallene Fenster. Am Worker wurde ausschließlich `inspect` für die Tests exportiert. Tonspurwahl, Filter, Caches, Entwürfe und Freigabe bleiben unverändert.

- Isolierte Windows-Tests vorher 54 gezielt und 124 insgesamt, danach 61 gezielt und 131 insgesamt. Keine Fehler oder übersprungenen Tests. Vulkan, FFmpeg und SRT-Prüfung liefen real. Die Tests simulierten die Übersetzung.
- Separater Vergleich der fünf bisherigen Klassen mit dem Ausgangsstand. Je Klasse ein leeres Fenster, fünf Einzelstatus und 25 geordnete Statuspaare ohne Audit. In allen 155 Fällen stimmten die bisherigen Ergebnisfelder und beide Rückgabecodes überein. Das isolierte negative Audit wechselt gezielt von streng 0 auf 2.
- `doctor --tools-only` und die YAMNet-Prüfung bestanden. Der vollständige Doctor erreichte Ollama nicht. Ein isolierter Testserver konnte nicht gestartet werden. Keine echte Modellantwort in diesem Vergleich.
- [Vier Audiokontrollen](SCENE-RESULTS.md#geräuschkontrollen-am-30-dezember-2026) mit und ohne YAMNet ergaben dieselben offenen Punkte. Rauschen führte mit simulierter Übersetzung zum Fehlalarm, Stille zur Prüfung. Beide strengen Läufe meldeten Code 2.
- Nächster Versuch mit unveränderter Tonbasis und echter lokaler Übersetzung. Anschließend die [unabhängige Hörreferenz](EVALUATION.md#feste-prüffälle-für-den-nächsten-hörvergleich) vor der Ausgabe markieren. Keine Erkennungsregel aus der kleinen Stichprobe ableiten.

## Zusammenführung vom 30. Dezember 2026

Die Windows-Entwicklung und der frühere Zweig für die Startprüfung sind zusammengeführt. Vor dem Arbeiten auch unversionierte Änderungen prüfen. Ausschließlich in einer separaten Kopie testen. Bestehende Installationen, Entwürfe und pausierte Warteschlangen bleiben unangetastet.

- Die isolierte Windows-Suite bestand mit 124 von 124 Tests. Der Pipeline-Test nutzte FFmpeg, Whisper Vulkan und die mitgelieferte Sprachprobe. Die Übersetzung und Fehlerantworten waren simuliert.
- Die Prüfung der Werkzeuge samt Modellprüfsumme bestand. Die vollständige Startprüfung meldete bei der Abnahme einen nicht erreichbaren lokalen Ollama-Dienst. Ein echter Übersetzungslauf und die Qualitätsprüfung über eine große Bibliothek stehen aus.
- Die GitHub-Prüfung verwendet synthetische Eingaben. Ohne installierte GPU-Komponenten überspringt sie die lokale Pipeline. Ein erfolgreicher Quellcodeabgleich aktualisiert keine laufende Installation.

## Arbeitsstand vom 22. Dezember 2026

Bei Dateisperren zuerst die Tests in `tests/resilience.test.mjs`, `tests/auto.test.mjs` und `tests/pipeline.test.mjs` ausführen. Die Windows-Tests blockieren echte Dateihandles. Der Pipeline-Test verwendet FFmpeg und Vulkan mit einer Testaufnahme sowie simulierte Modellantworten und HTTP-Fehler. Er prüft die Wiederverwendung des Audioergebnisses und den Entwurf ohne Veröffentlichung. Für die Ergebnisqualität bleibt eine separate Prüfung am Originalton erforderlich.

Ein aktiver Koordinator lädt den Worker je Achterblock neu. Änderungen in `auto.mjs` greifen erst beim nächsten regulären Start. Die aktive Gesamtstatusdatei darf nicht von einem zweiten Prozess korrigiert werden.

## Arbeitsstand vom 21. Dezember 2026

### Wiederanlauf und Tonprüfung

Die sieben zuletzt fehlgeschlagenen Filme des autorisierten Testlaufs wurden in der Entwicklungskopie mit Whisper Vulkan, YAMNet und lokalem Ollama erneut verarbeitet. Alle sieben erreichten die redaktionelle Prüfung. Neun Übersetzungsvorschläge aus zwei Filmen wurden am Originalton gegengehört. Bei fünf Filmen verblieb nach der Prüfung kein Vorschlag. Das ist kein Nachweis vollständiger Erkennung. Die Stichproben dienten auch zum Anpassen der Regeln und sind kein unabhängiger Abschlusstest.

- Erneute Verarbeitung über `node auto.mjs run "<Ordner>" --retry-failed-first` nur für den vorherigen, gestoppten oder abgeschlossenen Ordner. Ein laufender Worker lädt neue Regeln erst beim nächsten Start. Intakte abgeschlossene Ergebnisse werden übernommen. Redaktionelle Fassungen und Freigaben schützen.
- Ein kurzer Zweitdurchlauf prüft den Wortlaut, bei einzelnen Wörtern zusätzlich die Sicherheit der Erkennung. Ein überlappender gleichlautender deutscher Originalsatz kann eine Rückübersetzung entlarven. Bei digitaler Stille kann Whisper zweimal denselben Text erfinden. Deshalb wird der Pegel im tatsächlichen Zeitfenster des Vorschlags geprüft.
- Die Tests mit echten Filmen ergänzen die automatisierte Suite. In `pipeline.test.mjs` sind Whisper und FFmpeg echt, die Modellantworten simuliert. Für weitere Bewertungen zusätzliche, ungesehene Filmstellen mit bekannten Dialogen, Gesang und Effekten heranziehen. Zurückgehaltene echte Dialoge gesondert zählen.

Diese Übersicht trennt lokal getestete Funktionen von offenen Abnahmekriterien. Arbeite bei eigenen Tests mit einer frischen Projektkopie und separaten Testmedien.

| Priorität | Was vorhanden ist | Was noch zu belegen ist |
| --- | --- | --- |
| 1. Erkennung | [Musikprüfung und kurze Kontrollfenster](MUSIC.md), nach Gehör markierte Szenen mit unabhängiger Kritik der deutschen Vorschläge | Ungesehene, längere Mischszenen prüfen. Semantische Fehler bei Anreden, Namen, Idiomen und überlappender Rede bleiben offen. |
| 2. Durchsatz | [Vergleich von acht und 16 Abschnitten](SCENE-RESULTS.md#englische-tonspur-und-wahl-der-gruppengröße) mit je 320 Sekunden deutschem und englischem Filmton. Neuer Standard sind 16 Abschnitte. | Zusätzliche Sprachkombinationen, Wiederholungen und längere Laufzeiten mit unveränderter Ergebnisqualität prüfen |
| 3. Langlauf | 1.001 synthetische Filmdateien in 126 Gruppen mit simuliertem Analyseprozess genau einmal übergeben | Vollständiger isolierter Langlauf über mehr als 1.000 Filme, offene Fälle und Verluste nach Abbruch dokumentieren |
| 4. Bedienung und Auslieferung | Automatik, Jellyfin-Auswahl, manuelle Freigabe, lokale Verifikation der Whisper-Dateien | Bedienweg ab frischer Installation bis zur Anzeige der freigegebenen Spur im Zielplayer |

## Lokal geprüfte Teilziele

[Aktueller Gegencheck](SCENE-RESULTS.md#bedeutungsprüfung-und-sprachwahl-am-21-dezember-2026) mit Workflow 22, zehn Ausschnitten und 40 Hörmarken. Sowohl die strenge Szenenprüfung als auch der separate Modelltest mit vertauschter Reihenfolge melden offene Fälle. Bei der Freigabe müssen Originalzeilen und endgültige SRT-Blöcke den redaktionellen Prüfvermerk erfüllen. Siehe [Bedienung](../WORKFLOW.md).

[Musik und Dialog](SCENE-RESULTS.md#musik-und-dialog-am-21-dezember-2026) dokumentiert den fehlgeschlagenen strengen Test, die Nachprüfung der Anrede und die offenen Übersetzungsfehler.

Der letzte vollständige Windows-Lauf mit `node --test "tests/*.test.mjs"` ergab **95 bestandene Tests, 0 Fehler und 0 übersprungene Tests**. Die genannten Testdateien sind Teil dieser Suite. Die Messungen mit echtem Filmton, der Pausentest mit lokaler Übersetzung und die JFK-Zeitmessungen liefen separat. Bereinigte Messdaten der ersten sieben Szenenberichte liegen lokal unter `runs/scene-metrics-20261221/<Lauf-ID>.json`. Für weitere Messungen den [Bewertungsplan](EVALUATION.md) nutzen.

- `node --test tests/quality.test.mjs tests/benchmark.test.mjs tests/translation.test.mjs tests/scenes.test.mjs` enthält zusätzliche Regressionstests. Darunter sind 7.200 synthetische Rufe über zwei Stunden Filmzeit mit doppelten Randbeobachtungen. Diese Tests führen weder Whisper noch Ollama aus.
- Die [reale Pause und Wiederaufnahme](SCENE-RESULTS.md#pause-bei-laufender-übersetzung) während der Übersetzung übernahm die vorhandene Whisper-Gruppe und ließ die Freigabe offen.
- `node --test tests/monitor.test.mjs` bestand mit zwei Windows-Tests. Dazu gehörten 1.003 synthetische Filme in der Suche, die präzise Auswahl einer Zeile nach 24 Stunden, parallel geänderte Entwürfe und die Pause eines laufenden Testauftrags nach erneutem Öffnen.
- `node --test tests/scenes.test.mjs` prüft Eingangsdaten, Fensterwertung und Isolation. Das [Beispielmanifest](TESTING.md#referenzfenster-auswerten) wurde separat gegen den Parser und zwei simulierte Ergebniszeilen geprüft.
- Zwei vorhandene JFK-Messreihen ergaben für acht Abschnitte einen Median von 11,965 und für 16 Abschnitte 18,977 Audiosekunden je Sekunde Whisper-Laufzeit. Alle geprüften Abschriften entsprachen dem Referenztext. Diese nachträglich ausgewertete Messung umfasst allein Whisper. Die Szenenvergleiche messen zusätzlich die verstrichene Gesamtzeit einschließlich Übersetzung.

## Bei der nächsten Übergabe aktualisieren

Ersetze überholte Angaben in der Tabelle. Halte für jeden Nachweis den geprüften Stand, Befehl, Art der Eingabedaten, reale und simulierte Komponenten, Ergebnis und offene Einschränkungen fest. Verlinke auf den Test statt private Protokolle einzufügen. Führe für die nächste Änderung zuerst den kleinsten reproduzierbaren Fall aus.
