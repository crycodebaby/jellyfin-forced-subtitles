# Testplan und Aussagekraft

[Einstieg](../AGENTS.md) · [Architektur](ARCHITECTURE.md) · [Offene Nachweise](HANDOFF.md)

Arbeite in PowerShell 7 auf Windows x64, im Stamm einer isolierten Projektkopie. Nutze ausschließlich eigene Testdaten. Die echte Mediathek und die pausierte Warteschlange bleiben unberührt.

## Schneller Einstieg

```powershell
node --test tests/quality.test.mjs
node --test "tests/*.test.mjs"
git diff --check
```

Werte **bestanden**, **fehlgeschlagen** und **übersprungen** getrennt aus. Reproduziere zunächst den einzelnen Fehler. Prüfe nach der Korrektur den gesamten Ablauf.

| Nachweis | Was er belegt | Grenze |
| --- | --- | --- |
| `doctor.test.mjs` | Modellprüfsumme, lokale Modelllisten, Fehler beim Dienststart, abgelehnte Remote-Modelle und Rückgabecodes | Simulierte Dienste und abgefangene Prozessstarts. Echte Werkzeuge separat mit der Startprüfung prüfen. |
| `quality.test.mjs` | Zeitversatz, wiederholte Zurufe, Sprachkonflikte, Übersetzungsschema und Integrität von Zwischenständen | Vorgegebene Erkennungsdaten |
| `translation.test.mjs` | Widersprüchliche Sprachhinweise, Abbruch einer blockierten Anfrage, lokale llama.cpp-Endpunkte und Zuordnung der IDs | Simulierte HTTP-Anfragen, keine semantische Prüfung |
| `auto.test.mjs` | Ordnersuche mit 1.001 Testdateien, Übergabe in 126 Gruppen, Sperren, Pause, Prozessabbruch und Fortsetzung | Der Lasttest simuliert die nachgelagerte Filmverarbeitung. Der Absturztest beendet den Koordinator während einer simulierten Modellabfrage. |
| `queue.test.mjs`, `safety.test.mjs` | UI-Start, geschützte Dateien, Änderungen während der Prüfung und Wiederherstellung | Isolierte Testordner. Der positive FFmpeg-Fall erfordert FFmpeg. |
| `monitor.test.mjs` | Titelsuche, Filter, Editor-Sprung über 24 Stunden, Bearbeitungskonflikte, schreibgeschützte Vorschau und Pause nach erneutem Öffnen | Windows-Formular mit synthetischen Filmaufträgen. Die Gestaltung bei verschiedenen Bildschirmgrößen separat prüfen. |
| `scenes.test.mjs` | Validierung der Eingangsdaten, zeitliche Zuordnung von Treffern, Isolation und Bereinigung nach einem Fehler | Simulierte Medienprogramme und Analyse. Echte Szenen separat ausführen. |
| `pipeline.test.mjs` | Echte FFmpeg-Verarbeitung, Vulkan-Whisper, Ausfall und Wiederaufnahme mit gespeicherter Transkription | JFK-Sprachprobe mit simulierter Ollama-Antwort. Ohne lokale Komponenten wird der Test übersprungen. |
| `benchmark.test.mjs` | Auswertung von Messreihen | Kein Nachweis der Geschwindigkeit auf einer bestimmten GPU |
| `release.test.mjs` | Offline-Setup, Integrität, SRT-Fehler, Zeitmarken bis 48 Stunden | Synthetische Pakete. Für den Rundlauf mit FFmpeg muss die ausführbare Datei verfügbar sein. |

## Echte Filmszenen und Übersetzung

Die [Ergebnisse des ersten Szenenvergleichs](SCENE-RESULTS.md) zeigen, weshalb zusätzliche Treffer allein für die Auswahl der Segmentierung nicht ausreichen. Verwende den [Bewertungsplan](EVALUATION.md), um die Referenz vor der Analyse festzuhalten und Fensterzählung, Dialogqualität und Lesbarkeit getrennt zu prüfen.

1. Wähle rechtmäßig verfügbare Szenenkopien in einem separaten Testordner. Notiere vor dem Lauf anonymisierte Szenen-ID, Tonspur, Zeitfenster, erwartete Sprache, Aussage und bekannte Negativstellen. Trenne Entwicklungsbeispiele von bisher ungenutzten Kontrollszenen.
2. Decke kurze Einwürfe, wiederholte Rufe, gemischte Sätze, leise Sprache, Eigennamen und eine Grenze zwischen zwei 20-Sekunden-Abschnitten ab. Nimm auch reine deutsche Dialoge, Musik und Stille auf. Einsprachiges Material allein misst keine Sprachwechsel in einer deutschen Synchronfassung.
3. Prüfe Modell und Werkzeuge wie im [Funktionstest](../README.md#kurzer-funktionstest). Verwende die echte lokale Ollama- oder llama.cpp-Instanz ohne Testadapter. Halte Backend, Modellkennung, Programmstand und Cache-Nutzung fest. Verwende für den ersten Lauf einen frischen Ergebnisordner.
4. Vergleiche jede markierte Stelle mit Transkript, Prüfliste und SRT. Trenne **im Entwurf**, **nur zur Prüfung**, **als deutsch verworfen** und **gar nicht erkannt**. Ordne mehrfach erkannte Rufe einzeln zu. Zähle zusätzliche falsche Vorschläge und Dubletten gesondert.
5. Prüfe die deutsche Bedeutung durch Gegenhören. Bewerte besonders Verneinungen, Zahlwörter, Eigennamen und falsche Sprecherzuordnung. Kennzeichne unverständliche Stellen als offen. Eine formal gültige SRT beweist keine korrekte Übersetzung.

Für den Vergleich zweier Versionen muss der Nenner gleich bleiben. Berichte die Anzahl echter Fremdsprachenstellen sowie den Anteil korrekt zugeordneter Stellen im Entwurf und zusätzlich den Anteil einschließlich Prüfliste. Bei null Referenzstellen sind diese Anteile undefiniert. Berichte dann die Zahl der Fehlalarme. Veröffentliche nur aggregierte Werte und anonymisierte Fehlerklassen.

### Referenzfenster auswerten

Speichere eine lokale JSON-Datei als `manifest.json` außerhalb des Git-Projekts. Das Beispiel nimmt eine Testkopie auf D: an. Passe den Pfad, den absoluten FFprobe-Streamindex und die Zeitmarken an deine eigene Szene an.

```json
[
  {
    "path": "D:/Test/Film.mkv",
    "stream": 1,
    "start": 15,
    "seconds": 30,
    "windows": [[0, 5, "german"], [6, 10, "foreign"]]
  }
]
```

`start` ist die Startsekunde im Film. Die Fenster beziehen sich auf den Anfang des Ausschnitts. Der erwartete fremdsprachige Dialog liegt im Beispiel also bei Filmsekunde 21 bis 25. Fenster müssen aufsteigend, überschneidungsfrei und vollständig innerhalb des Ausschnitts liegen. Das Skript weist Quellen auf E: und verknüpfte Eingaben ab.

| Referenz im Manifest | Erwartung im Test |
| --- | --- |
| `german` | Deutsche Rede, kein fremdsprachiger Vorschlag |
| `foreign` | Fremdsprachige Rede mit deutschem Vorschlag |
| `song` | Gesang, als Musik eingestuft |
| `instrumental` | Instrumentalmusik. Eine explizite Musikklassifikation und das Ausbleiben jeder Zeile getrennt zählen. |
| `speechOverMusic` | Fremdsprachige Rede über Musik mit deutschem Vorschlag |

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json"
```

Der Lauf extrahiert die Tonspur und verarbeitet sie mit Whisper und dem eingestellten lokalen Übersetzungsmodell in einer eigenen Projektkopie unter `runs/scenes/test-*/`. Der Pfad zu `metrics.json` erscheint im Terminal. Die Datei enthält nach jeder Szene die bisherigen Gesamtwerte, das verwendete Backend und die Zuordnung der Fenster. `scenes[].folder` verweist relativ zum jeweiligen Testordner auf vorhandene Prüfdateien. Es findet keine Freigabe statt. Behandle den gesamten Testordner als privat. Auch nach der Bereinigung temporärer Medien- und Modellkopien können dort Transkripte, Entwürfe und Protokolle liegen.

| Ergebnis | Bedeutung |
| --- | --- |
| `hit` | Im fremdsprachigen Referenzfenster gibt es einen zeitlich passenden fremdsprachigen Vorschlag mit deutschem Text. |
| `falseAlarm` | Ein solcher Vorschlag liegt in einem Fenster für Deutsch, Gesang oder Instrumentalmusik. |
| `review` | Mindestens eine passende Zeile erfordert eine Prüfung und kein vorrangiges Ergebnis liegt vor. |
| `miss` | Im fremdsprachigen Fenster wurden alle passenden Zeilen als deutsch eingestuft. |
| `correctGerman` | Im deutschen Fenster wurden alle passenden Zeilen als deutsch eingestuft. |
| `correctMusic` | Die passende Zeile wurde im Fenster für Gesang oder Instrumentalmusik als Musik eingestuft. |
| `dialogAsMusic` | Eine Zeile im Sprachfenster wurde als Musik eingestuft. |
| `musicAsGerman` | Eine Zeile im Musikfenster wurde als deutsche Rede eingestuft. |
| `noSpeech` | Keine passende Zeile, unabhängig von der Referenzsprache. Bei erwartetem Dialog auch als Auslassung untersuchen. |
| `errors` | Anzahl technischer Fehler bei Szenen oder im Lauf. Betroffene Szenen gesondert nachprüfen. |

Die Auswertung erfolgt pro Fenster. Seit der Erweiterung um Musik müssen sich Zeile und Referenzfenster mindestens 100 Millisekunden und mindestens um die Hälfte des kürzeren Intervalls überdecken. Ein kürzeres Fenster kann damit keinen Treffer erzielen. Die ursprüngliche Messreihe verlangte nur die relative Zeitüberdeckung.

Bei Mischfällen erhält das erste vorhandene Ergebnis dieser Reihenfolge Vorrang — `falseAlarm`, `dialogAsMusic`, `musicAsGerman`, `miss`, `review`, `hit`, `correctGerman`, `correctMusic`. Fehlt eine passende Zeile, gilt `noSpeech`. Frühere Berichte zählten Treffer vor offenen Fällen. Vergleiche die Einzelzeilen. `pendingRows` erfasst offene Zeilen einschließlich solcher außerhalb der markierten Fenster. `auditHolds` zählt negative Modellurteile. Ein offener Eintrag lässt die strenge Prüfung scheitern.

Bei laufendem lokalem Modell prüft `node tools/qa-challenge.mjs` zehn synthetische Übersetzungen in zwei Reihenfolgen. Es gelten dieselben Backend-Variablen wie beim Worker. Pro Reihenfolge erwartet der Test fünf Sperren und fünf akzeptierte Kontrollzeilen. Exitcode 2 bedeutet eine Abweichung. Das ist ein Texttest ohne Whisper und ohne Filmzugriff.

### Strenge Prüfung für Regressionstests

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json" --strict
```

| Exitcode | Aussage |
| --- | --- |
| 0 | Regulär lief der Test ohne technischen Fehler. Mit `--strict` bestand zusätzlich die automatische Prüfung. |
| 1 | Aufruf oder Verarbeitung fehlgeschlagen. Prüfe den Fehler, bevor du die Fälle fachlich bewertest. |
| 2 | Nur mit `--strict`. Eine Zeile oder ein Fenster weicht von der Erwartung ab, eine Zeile ist mehreren Fenstern zugeordnet, ein Vorschlag liegt außerhalb aller Fenster oder es gibt Lesewarnungen. |

`audioModelDigest` kennzeichnet die Gewichte der [Musikerkennung](MUSIC.md). Ein leerer Wert bedeutet einen Lauf ohne akustische Musikprüfung. `readingWarnings` enthält pro Szene die Zeilen-IDs und im Gesamtergebnis deren Anzahl. Sie zählen getrennt von `review`, weil auch echte Treffer für die verfügbare Zeit zu lang sein können. Ein technisch gültiges SRT beweist weder korrekte Übersetzung noch Lesbarkeit.

Die strenge Prüfung akzeptiert bei Fenstern und zugeordneten Zeilen nur `hit`, `correctGerman` und `correctMusic`. Auch leere Instrumentalfenster und unmarkierte, eventuell berechtigte Vorschläge lösen daher eine Nachprüfung aus. Der Exitcode ersetzt keine sprachliche Freigabe.

### Vergleich zweier Messberichte

Neuere Berichte enthalten zusätzlich die folgenden Felder. Bei älteren Läufen sind fehlende Werte unbekannt.

| Feld | Verwendung |
| --- | --- |
| `workerDigest` | SHA-256 der verwendeten `subtitle-queue.mjs`. Bei einem reinen Vergleich der Gruppengröße sollte der Wert gleich bleiben. |
| `batchSize` | Eingestellte Zahl der Audioabschnitte pro Whisper-Aufruf. Die letzte Gruppe kann kleiner sein. |
| `scenes[].reviewDigest` | SHA-256 über Zeitgrenzen, Original, Sprachhinweise, Einstufung, deutschen Text und Prüfgrund aller Zeilen. Laufpfade und Gruppen-IDs gehen nicht ein. |
| `scenes[].lines` | Anzahl aller Zeilen der Prüfliste, einschließlich deutscher und unklarer Zeilen. |
| `scenes[].outsideWindowDrafts` | Vorschläge ohne Zuordnung zu einem Referenzfenster. Jeden einzeln gegenhören. Auch ein echter, bisher unmarkierter Dialog kann darunter sein. |
| `scenes[].outsideWindowRows` | Nicht zugeordnete Zeilen aller Klassen mit ID, Einstufung und Zeitangaben. |
| `scenes[].multiWindowRows` | Zeilen, die mehreren Referenzfenstern zugeordnet wurden. Die Fensternummern beginnen bei 1. |
| `scenes[].windows[].cueResults` | Einstufung, Ergebnis und Fensternummern je zugeordneter Zeile. Damit werden gemischte Ergebnisse sichtbar. |

Bei gleichem `reviewDigest` sind die verglichenen Inhalte reproduzierbar. Eine identische Fehlübersetzung kann in beiden Läufen vorkommen. Für Aussagen über Qualität und Durchsatz zusätzlich Eingangston, Tonspur, Modellversion, Backend und Zeitfenster konstant halten.

## Durchsatz messen

```powershell
./Benchmark.ps1 -BatchSize 1,4,8,16 -Rounds 3
```

Die 11-Sekunden-JFK-Probe misst die Whisper-Verarbeitung. Vergleiche die Medianwerte ausschließlich für Größen, bei denen alle Abschriften der Referenz entsprechen. Eine schnelle JFK-Konfiguration muss sich in den Filmszenen erneut bewähren. Die Empfehlung stellt keine Einstellung automatisch um.

| Auswertung | Aufruf aus PowerShell |
| --- | --- |
| Gespeicherte Messreihe | `./Benchmark.ps1 -ResultsCsv '<Pfad zur results.csv>'` |
| Vorhandene Filmgruppen | `./Benchmark.ps1 -FilmFolder '<Pfad zu runs/queue/ID>'` |

Die Filmgruppenmessung verwendet Kernzeit ohne Randkontext und trennt FFmpeg-Vorbereitung von Whisper-Inferenz. Wiederholte Arbeit an denselben Abschnitten zählt erneut. Alte, unterbrochene und fehlerhafte Gruppen getrennt berichten. Für den Gesamtdurchsatz zusätzlich die reale Zeit bis zum vollständigen Entwurf einschließlich Übersetzung messen. Vergleichsläufe mit und ohne Cache separat ausweisen.

## Manuelle Freigabe und Wiederanlauf

- Vorschau starten, Anzahl und Pfad prüfen, Analyse anhalten und Fenster neu öffnen. Die Vorschau darf den letzten Lauf nicht verdrängen. Fortsetzen darf gültige Abschnitte wiederverwenden.
- Bei einem Testfilm mit defekter Tonspur muss der Fehler sichtbar bleiben. Der nächste gültige Film muss einen eigenen, zum Film gehörenden Entwurf erhalten.
- Bearbeiteten Entwurf speichern, Film wechseln und zurückkehren. Prüfe, dass Korrekturen erhalten sind und bis zur Freigabe keine neue SRT im Filmordner liegt.
- Freigabe nur im temporären Testordner prüfen. Vorhandene, zwischenzeitlich geänderte und mehrdeutige Zieldateien müssen geschützt bleiben. Prüfe die fertige Spur zusätzlich im Zielplayer.
