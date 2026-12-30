# Szenenwertung v3

Diese Offline-Prüfung sucht technische Gegenbeispiele. Sie verändert weder die Erkennung noch die Veröffentlichung. [Wertung v2](TESTING.md#referenzfenster-auswerten) bleibt unverändert. Für eine Prüfung von Bedeutung und tatsächlichem Bedarf gilt der [Blindtest](BLINDTEST.md). Die Bewertung v3 setzt immer `semanticApproval: false`.

## Eingaben und Wiederholung

1. Vor dem Modelllauf Referenz auf der gewählten, gehörten Tonspur festlegen. Pro unabhängiger Tonquelle eine Kontrollgruppe zurückhalten. SHA-256 der exakten UTF-8-Dateibytes außerhalb des veränderlichen Ordners sichern. Millisekunden gelten ab Beginn des Ausschnitts, Start inklusive und Ende exklusive. IDs sind positive ganze Zahlen und innerhalb ihrer Liste eindeutig.
2. Beim abgeschlossenen Lauf die vollständige ursprüngliche Prüfliste und den tatsächlich gerenderten SRT-Entwurf sichern. Mit `receipt(source, rows, srt)` aus `tools/scene-evidence.mjs` den Inventareintrag bilden. Dabei die unveränderte Reihenfolge der JSON-Felder erhalten. Abschluss und Identität zunächst an der Quelle prüfen, dann das Inventar getrennt fixieren. Nie ein fehlendes Inventar aus einer nachträglich gekürzten Eingabe erneuern.
3. Das private Laufpaket mit allen Zeilen, Entwürfen und eventuellen Zusatzbeobachtungen versionieren und dessen Hash sichern. Eine Änderung erfordert einen neuen Vergleich. Die Auswertung schreibt JSON auf die Konsole, liest keine Filmdateien und startet keine Dienste.

```powershell
node tools/scene-v3.mjs reference.json run.json inventory.json $referenceHash $runHash $inventoryHash
```

Die drei Hashes stammen aus der vorherigen Erfassung. Das erneute Hashen derselben möglicherweise geänderten Dateien prüft ihre Herkunft nicht. Vollständigkeit ist nur gegenüber der eingefrorenen Referenz und dem erfassten Inventar überprüfbar. Ein Fehler, der bereits vor der Erfassung alle Belege gleichermaßen verändert hat, bleibt mit diesen Hashes allein unentdeckt.

### Schema 3

| Datei | Inhalt |
| --- | --- |
| `reference.json` | `schema: 3`, positive `version`, `origin` mit `synthetic`, `development` oder `blind`, nicht leere Liste `scenes`. |
| Referenzszene | `id`, `sourceHash` der geprüften Quelle, absoluter `stream`, `durationMs`, sortierte überschneidungsfreie `windows`. Für kurze Prüfszenen bis 256 Fenster und 256 Zeilen ausgelegt. |
| Fenster | `id`, `start`, `end`, `kind`. Für `required` die tatsächlich gesprochene fremde `language`, optional die unabhängig gesetzte `display`-Zeit mit `start` und `end`. Für `negative` optional `category` aus `german`, `onScreen`, `noise`, `silence`, `music`, `song`, `intentional`. Bei `uncertain` bleibt die Wertung offen. Lücken sind ungeprüft. |
| Lauf und Inventar | Jeweils `schema: 3`, `referenceHash`, `configurationHash`, `asr` aus `vulkan`, `cuda` oder `simulated`, `translation` aus `local` oder `simulated` sowie `scenes`. Diese Angaben beschreiben den belegten Versuchsaufbau. Der Auswerter kann die tatsächliche Modellausführung nicht aus den Kennzeichen ableiten. |
| Inventarszene | Identität der Referenzszene ohne Fenster, `rowCount`, `reviewHash` über `JSON.stringify(rows)` und `srtHash` über den SRT-Text samt Zeilenumbrüchen. |
| Laufszene | Dieselbe Identität und `status` mit `complete`, `aborted` oder `error`. Bei Abschluss vollständige `rows` aus der Prüfliste und `srt` als Text. Ein leerer Entwurf hat `srt: ""`. Fehlende Szenen werden aus der Referenz ergänzt und sperren den Lauf. |
| Zusatzdaten | Optional `annotations` zur bestehenden Zeilen-ID mit `raw` als absolute Rohzeit, `activity` mit `frames`, `speech`, `music`, `meaning` aus `correct`, `wrong`, `uncertain` oder `targetLanguage`. Kein Überschreiben erfasster Zeilenfelder. |
| Geprüfte Gruppen | Optional `groups` mit beispielsweise `{"references":[1],"cues":[1,2],"approved":true}`. Vorher die Zuordnung unabhängig prüfen. Jedes Mitglied nur einmal verwenden. Eine Gruppenbestätigung gibt keine Übersetzung frei. |

Die lauffähigen Minimalbeispiele stehen in `tests/scene-v3.test.mjs`. Unbekannte Rohzeiten und Akustik bleiben leer. `asr`, `translation`, `audit`, `review` und `srt` unter `hashes` beziehen sich auf die dokumentierten Stufenfelder der exportierten Zeilen bzw. die SRT. Der ASR-Hash erfasst die im Export verfügbaren Erkennungsmerkmale. Er ersetzt keine Sicherung der ursprünglichen Decoderausgabe. Laufpfade können den Hash der kompletten privaten Prüfliste ändern. Bei Wiederholungen zusätzlich die Stufen, Regeln, Quellen und Konfiguration vergleichen.

## Was als technischer Treffer zählt

- Sprechzeiten bestimmen die Zuordnung. Das Verfahren sucht die größte Summe überdeckter Millisekunden über alle eindeutigen Paare. Ein Gleichstand mit alternativen Paarungen bleibt mehrdeutig. Ein unabhängiger Test enumeriert kleine Zuordnungen vollständig. Teilung und Zusammenfassung sind nur als geprüfte 1:n- oder n:1-Gruppe zulässig. Keine doppelte Verwendung von Zeilen.
- v3 verwendet zunächst **80 % Abdeckung auf beiden Seiten** und **höchstens 250 ms Abweichung pro Sprechgrenze**. Diese Arbeitswerte für Regressionstests sind noch nicht am Hörkorpus kalibriert. Eine bestätigte Negativstelle darf keine direkte Sprechzeit abbekommen. Ungeprüfte Zeiträume, unbekannte Sprache, falsche Sprache, Konflikte, Mehrfachbelegung, zusätzliche Vorschläge, ausstehende Prüfungen und negative Urteile bleiben sichtbar.
- Für jede einzelne Äußerung müssen sowohl die zugewiesene Sprechzeit als auch die tatsächliche Anzeige mindestens 80 % ihrer Referenzsprechzeit abdecken. Das gilt auch für das kürzeste Mitglied einer Zusammenfassung. Bei einer geprüften Teilung sperrt eine innere Lücke über 250 ms die technische Abnahme. `assignedGapMs` und `displayGapMs` messen jeweils die längste solche Lücke. `internalGapMs` berücksichtigt zum Vergleich alle direkten Vorschläge.
- `missedMs` und `overhangMs` beziehen sich auf die eindeutige Paarung. Bei Gruppen sind Gruppenzeiten nur einmal zu zählen. `draftGapMs` misst zusätzlich die Lücke über alle direkten Vorschläge, `duplicateMs` die mehrfach belegte Sprechdauer. Einzelfenster können deshalb Zeitabdeckung haben, obwohl ihnen kein eigener Treffer zugeordnet wurde. `duplicates` zählt zusätzliche Zeilen mit identischen Sprechgrenzen und gleichem normalisiertem Zieltext. Gleichlautende Antworten zu verschiedenen Zeiten sind zulässig.
- Ein direkter Vorschlag vollständig in bestätigten Negativbereichen ist ein `falseAlarm`. Eine Zeile über einer Sprach- und einer Negativstelle erhält `negativeIntrusion`. Das beschreibt einen Zeitfehler und beweist keine zweite erfundene Äußerung. Eine leere, vollständig geprüfte Negativszene kann technisch bestehen, liefert aber keinen positiven Geräuschklassifikationsbeleg.
- Der SRT-Text muss zu allen direkten Zeilen in derselben Reihenfolge passen. Die Anzeige darf kurze Antworten auf die übliche Sekunde verlängern. Bei bestätigtem deutschem Anschlussdialog, anderer erforderlicher Rede, vorhandener Einblendung oder einer überlappenden Anzeige wird der Konflikt gemeldet. `displayEndVsSpeechMs` beschreibt den Abstand zur Sprechzeit. Nur `editorialEndDeltaMs` vergleicht mit einer separat gesetzten redaktionellen Grenze. Ohne Referenz bleibt dieser Wert `null`. Der Fernseher wurde damit nicht gemessen.
- Pro notwendiger Äußerung gibt es genau ein Hauptergebnis. `hit`, `review`, `miss`, `ambiguous`, `mismatch`, `aborted`, `error` und `missingScene` verbleiben im Nenner. Zusatzgründe und Fehlertypen können zusammen auftreten. `unknownSource`, `unknownTarget`, `meaningOpen` und `displayReferenceOpen` zeigen fehlende Nachweise. Ein `audit` mit `ok` ist keine unabhängige Sinnprüfung.
- Eine fehlende Ausgangssprache ohne brauchbare ASR-Sprachangabe sperrt den technischen Treffer. Eine fehlende Zielsprache oder `und` lässt die Zielsprachenprüfung offen. Eine abweichende oder ausdrücklich gemischte Zielsprache sperrt den Treffer. Der Test leitet keine Sprache aus der Schreibweise des übersetzten Textes ab.
- Für den Textnachweis zählen Buchstaben und Zahlen außerhalb von Formatbefehlen. Eine leere Kursivmarkierung, ein bloßer Positionsbefehl oder `&nbsp;` liefern keinen Wortbeleg. Formatierte kurze Wörter bleiben zulässig. `readingCharacters` schätzt die sichtbaren Unicode-Codepunkte nach NFC-Normalisierung, Vereinheitlichung der Leerzeichen und Entfernen von Formatbefehlen und standardmäßig unsichtbaren Zeichen. Die Schätzung berücksichtigt numerische Zeichenreferenzen und eine begrenzte Liste benannter Zeichen. Unbekannte benannte Zeichen allein gelten nicht als Wort. Mehr als 20 Zeichen pro Sekunde oder über 84 Zeichen ergeben eine Warnung. Die technische SRT-Prüfung mit FFmpeg und die Sichtkontrolle im Player sind separate Schritte.
- Die Ausgabe enthält keine Dialogtexte. Auch Hashes und Prüfdaten vertraulich behandeln. Übergreifend nur anonymisierte Summen und Fehlerarten weitergeben.

## Exitcodes und Wiederanlauf

**0** bedeutet technisch bestanden, **2** eine vollständige Messung mit offenen oder negativen Befunden, **1** ungültige Daten, Abbruch, fehlende Szene oder technische Störung. Auch bei Code 0 ist keine Veröffentlichung zulässig, solange die menschliche Freigabe fehlt. Bei einem Abbruch niemals die bloße Existenz eines Berichts als Abschluss werten. Vollständiges JSON, Prozessende, Hashes, `complete` und `exitCode` zusammen prüfen. Bei intakten eingefrorenen Eingaben den Offline-Lauf wiederholen. Beschädigte Daten aus dem unveränderten Original wiederherstellen oder den Test in einem frischen Ordner neu durchführen.

## Isolierte Audiokontrollen

```powershell
$env:JFS_FFMPEG_DIR = Split-Path (Get-Command ffmpeg.exe).Source -Parent
node tools/scene-controls.mjs --vulkan-simulated
```

Nur in einer isolierten Windows-Testkopie mit geprüften lokalen Komponenten und freier GPU aufrufen. Das Werkzeug erzeugt acht feste Fälle aus rosa Rauschen und der mitgelieferten Sprachprobe. Es verwendet den unveränderten Worker mit Whisper Vulkan, YAMNet und einer absichtlich großzügigen Simulation für Modellliste, Übersetzung und Audit. Die Testdateien unter `runs/` bleiben lokal. Die WAVs des Generators werden nach Rückkehr und bei behandelbaren Fehlern entfernt. Nach hartem Abbruch erst das Prozessende prüfen. Jeder neue Versuch erhält neue Ordner und leere Caches.

Der Kontrolllauf prüft die Abschlussbelege, GPU-Gruppen und Eingaben der einzelnen Szenen. Bei `noSpeech` ohne Verweis auf eine Prüfliste verlangt er eine eindeutige Quellzuordnung und für jeden 20-Sekunden-Abschnitt einen abgeschlossenen GPU-Durchgang mit geprüftem leerem Zwischenergebnis. Ein fehlender Abschnitt ist ein technischer Fehler.

Der Lauf führt zusätzlich YAMNet über die vollständigen Kontroll-WAVs aus. Gezählt werden im Sprechintervall liegende Frame-Mitten mit mindestens 0,42 Sprache bzw. 0,45 Musik. Diese Beobachtung kann von den kontextabhängigen Ausschnitten des Workers abweichen und schaltet keine Zeile stumm. Bekannte Fehler führen absichtlich zu Code 2. Siehe [Messbericht](SCENE-RESULTS.md#technische-gegenprobe-der-wertung-v3) und [GPU-Vergleichsplan](GPU-COMPARISON.md).
