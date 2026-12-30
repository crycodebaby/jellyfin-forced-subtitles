# Testplan und Aussagekraft

[Einstieg](../AGENTS.md) · [Architektur](ARCHITECTURE.md) · [Offene Nachweise](HANDOFF.md)

Arbeite in PowerShell 7 auf Windows x64, im Stamm einer isolierten Projektkopie. Nutze ausschließlich eigene Testdaten. Die echte Mediathek und die pausierte Warteschlange bleiben unberührt.

## Whisper Studio

### Dialogprüfung ohne neue Inferenz

Die beiden unabhängig verfassten Sätze mit jeweils 52 künstlichen Sprachpaaren sind durch Prüfsummen in den Referenzdateien fixiert. Der Erzeuger erhält nur Sprachcode und beide Texte. Die Vergleichsprüfung ergänzt für beide Varianten ein simuliertes positives Audit. Gezählt werden Warnungen bei problematischen und bei korrekten Paaren. Unsichere Beispiele bleiben eine eigene Gruppe. Der erste Satz wurde zur Weiterentwicklung herangezogen. Der zweite war bis zum ersten Vergleich zurückgehalten und ist jetzt ebenfalls bekannt. Für eine neue blinde Bewertung andere Beispiele verwenden.

```powershell
node --test tests/studio-dialog.test.mjs tests/studio-provenance.test.mjs
node --test --test-concurrency=2 "--test-skip-pattern=^(real Vulkan audio|CLI round trip on synthetic silence|WPF and the real CLI reopen)" "tests/*.test.mjs"
node tools/studio-dialog-report.mjs $versuchsordner $vorherGesicherterHash
```

Der letzte Befehl verwendet ausschließlich die gespeicherten JSON-Dateien des [synthetischen Versuchs](STUDIO-AUDIO.md). Der externe Hash bezieht sich auf `studio-comparison.json`. Die frühere Erzeugung muss sich zuerst exakt wiederholen lassen. Dann werden dieselben Workerzeilen und Aktivitätsdaten mit der Dialogprüfung verarbeitet und gegen dieselbe v3-Referenz ausgewertet. Code 2 bleibt ein negatives technisches Qualitätsurteil. Code 1 bedeutet einen Fehler der Reproduktion. Die Gesamtsuite oben schließt zusätzlich zum Vulkan-Test die beiden Tests mit realer YAMNet-Inferenz aus.

`dialogInventory` zählt den Wechsel vom Worker zum Studio einmal je Zeilen-ID. Die Untergruppen für vorhandene deutsche Texte und für den französischen Erkennungshinweis sind Teilmengen. Der Modellstatus vor der Filterung lässt sich daraus nicht rekonstruieren. `withReason` zählt Zeilen mit Hinweisen. Die tatsächliche Zahl offener Entscheidungen hängt zusätzlich von der Redaktion ab.

`listeningGaps` liefert dem lokalen Prüfer die Lücken zwischen allen ursprünglichen Workerzeilen einschließlich Randzeiten. Überlappungen zählen einmal. Die aktivitätsgestützten Teilintervalle bleiben von nicht gemessener Zeit getrennt. Musik und zurückgestellte Zeilen gelten als vorhandene Zeilen. Unter ihnen verborgene Sprache ist mit dieser Methode nicht erkennbar. `workerGapMs` misst den ursprünglichen Leerraum, `shiftedGapMs` den zusätzlichen Leerraum nach Zeitverschiebungen. Beide unterscheiden sich von `draftGapMs`, das ausschließlich notwendige Referenzzeit ohne direkte Einblendung zählt. Die Ausgabe des Berichts enthält nur Summen und Prüfsummen.

### Gegenprobe zu mehrteiliger Verneinung

`node --test tests/studio-polarity.test.mjs` vergleicht die bisherige Warnung mit drei zusätzlichen Regeln auf unabhängig formulierten Textpaaren. Jede Spalte enthält die Warnungen der bisherigen Variante. Die beiden neuen Sätze sind durch getrennte SHA-256-Werte eingefroren. Vor der Übernahme musste die neue Regel weitere Fehler erkennen, ohne zusätzliche Warnungen auf richtigen Kontrollpaaren auszulösen.

| Stichprobe | Dialog V1 | Satzteilfolge | Anzahl verneinter Teile | Nur Kurzantwort |
|---|---:|---:|---:|---:|
| 24 fehlerhafte mehrteilige Aussagen | 8 | 21 | 15 | 8 |
| 24 korrekte mehrteilige Aussagen | 5 | 5 | 5 | 5 |
| 6 offene Aussagen | 1 | 1 | 1 | 1 |
| 18 fehlerhafte Antworten mit Zusatz | 7 | 13 | 7 | 7 |
| 18 korrekte Antworten mit Zusatz | 3 | 4 | 3 | 3 |
| 2 offene Antworten | 0 | 0 | 0 | 0 |

Die Satzteilfolge warnt auch bei korrekter Umstellung. Die Zählregel verwechselt eine positive Umschreibung wie „Er schweigt“ mit dem Verlust einer Verneinung. Der eng begrenzte Antwortvergleich erkennt einen einzelnen gezielten Kontrast, bringt auf den neuen Gruppen keinen Zusatznutzen. Keine der drei Regeln ist Teil des Studioablaufs. Die Versuche lassen sich unter `tests/studio-polarity-experiment.mjs` nachvollziehen. Es wurden weder Modellantworten noch Hörzeiten gemessen.

### Weitere Studio-Tests

```powershell
node --test "tests/studio-*.test.mjs"
node --test tests/studio-provenance.test.mjs
```

Die [Studio-Tests](STUDIO.md) prüfen die akustischen und sprachlichen Regeln, die gesonderte Redaktion, konkurrierende Fenster, Prozessabbruch, Wiederanlauf und die Bindung an die MED-Freigabe. Der Windows-Test lädt WPF ohne sichtbares Fenster. Er prüft die Oberfläche mit kontrollierten Antworten und zusätzlich einen lokalen Durchlauf mit CLI, SQLite, FFmpeg und YAMNet auf synthetischer Stille. Die bestätigte Modellherkunft und der Empfänger sind Testattrappen. Für die Belegbindung auch ohne Untertitelspur ist MED-1.2c.2 erforderlich. Kein Test erteilt eine reale Freigabe.

Die [Herkunftsprüfung](STUDIO.md#technische-herkunft-der-übersetzung) verwendet echte lokale Signaturen über synthetische Ollama- und llama.cpp-Nachrichten. Die Tests prüfen unter anderem Antworttausch trotz gleicher IDs, erfolgreiche Teilantworten, Geräuschzeilen, Überlappungen, alternative Ports, Modellwechsel, Bearbeitungen, konkurrierende Fenster, beschädigte Belege und erneutes Öffnen. Keine echte Modellantwort oder Bedeutungsbestätigung.

Der [separate Audioversuch mit Offline-Wiederholung](STUDIO-AUDIO.md) misst den ursprünglichen und neuen Entwurf auf denselben Erkennungsdaten. Ein reproduziertes negatives Qualitätsurteil hat Code 2. Die Studio-Tests benötigen keinen GPU-Auftrag. Die vollständige Suite enthält dagegen einen echten Vulkan-Test. Während einer anderweitig belegten GPU diesen ausdrücklich ausschließen.

```powershell
node --test --test-concurrency=2 "--test-skip-pattern=^real Vulkan audio" "tests/*.test.mjs"
```

Für den gemeinsamen Nachweis im separaten Media-Server-Projekt die geprüfte Studio-Kopie als `SMAIRYS_KLARA` eintragen. `node --test tests/studio.test.ts tests/recovery.test.ts` umfasst den echten lokalen HTTP-Empfänger. Auf ausgeführte Studio-Tests und übersprungene Fälle achten. `npm run studio:pilot -- --verify` prüft zusätzlich den Teststarter ohne sichtbares Fenster. Keine echte Übersetzung oder menschliche Freigabe.

## Schneller Einstieg

Für neue Vergleiche die [technische Szenenwertung v3](SCORING-V3.md) mit eingefrorener Referenz, Inventar und Laufdaten verwenden. Die Fensterprüfung weiter unten beschreibt den unveränderten v2-Rückweg. Die getrennte Vulkan-Diagnose braucht eine isolierte GPU-Zeit und simuliert bewusst die Übersetzung.

```powershell
node --test tests/quality.test.mjs
node --test tests/media-handoff.test.mjs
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
| `scenes.test.mjs` | Tonspurauswahl, neun Referenzklassen, Zeitgrenzen, Audit, Summen, Abbruch und Bereinigung | Simulierte Medienprogramme und Analyse. Echte Hörproben separat ausführen. |
| `pipeline.test.mjs` | Echte FFmpeg-Verarbeitung, Vulkan-Whisper, Ausfall und Wiederaufnahme mit gespeicherter Transkription | JFK-Sprachprobe mit simulierter Ollama-Antwort. Ohne lokale Komponenten wird der Test übersprungen. |
| `benchmark.test.mjs` | Auswertung von Messreihen | Kein Nachweis der Geschwindigkeit auf einer bestimmten GPU |
| `release.test.mjs` | Offline-Setup, Integrität, SRT-Fehler, Zeitmarken bis 48 Stunden | Synthetische Pakete. Für den Rundlauf mit FFmpeg muss die ausführbare Datei verfügbar sein. |

## Übergabe an den Media Server

[Acht Tests](../tests/media-handoff.test.mjs) mit eigener temporärer SQLite-Datenbank und künstlicher Redaktion. Die Netzantworten sind simuliert. Abbruch vor und nach dem Auftrags- sowie Quittungs-Commit geschieht in echten Kindprozessen. Die Wiederholungen prüfen unter anderem eine verlorene Antwort, veraltete Belege, falschen Text mit dazu passender Prüfsumme und einen zweiten fälligen Auftrag während einer Wartezeit.

Für den gemeinsamen Nachweis im separaten Serverprojekt `SMAIRYS_KLARA` im Testprozess auf diesen geprüften Arbeitsordner setzen und `node --test tests/publication.test.ts` mit FFmpeg und FFprobe ausführen. Die gemeinsame Prüfung muss tatsächlich laufen. Sie verbindet beide Module über lokales HTTP mit einer synthetischen Film- und Textfassung. Weder Sprachqualität noch Wiedergabe am Fernseher werden damit abgenommen.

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
| `silence` | Stille ohne Dialog |
| `noise` | Umgebungsgeräusch ohne Dialog, etwa Straße oder Raumton |
| `germanOverNoise` | Deutsche Rede über Geräuschen, kein fremdsprachiger Vorschlag |
| `foreignOverNoise` | Fremdsprachige Rede über Geräuschen mit deutschem Vorschlag |

Prüfe zuerst die gewählte Spur am Ton. `stream` ist der absolute FFprobe-Index, einschließlich davor liegender Video- und Untertitelstreams. Frage bei Mehrdeutigkeit gezielt nach der deutschen Hauptspur. Der Szenentest extrahiert genau den angegebenen Stream und mischt ihn auf 16 kHz mono. Er prüft weder die automatische Vorauswahl noch die ursprünglichen Einzelkanäle.

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json"
```

Der Lauf extrahiert die Tonspur und verarbeitet sie mit Whisper und dem eingestellten lokalen Übersetzungsmodell in einer eigenen Projektkopie unter `runs/scenes/test-*/`. Der Pfad zu `metrics.json` erscheint im Terminal. Die Datei enthält nach jeder Szene die bisherigen Gesamtwerte, das verwendete Backend und die Zuordnung der Fenster. `scenes[].folder` verweist relativ zum jeweiligen Testordner auf vorhandene Prüfdateien. Es findet keine Freigabe statt. Behandle den gesamten Testordner als privat. Auch nach der Bereinigung temporärer Medien- und Modellkopien können dort Transkripte, Entwürfe und Protokolle liegen.

| Ergebnis | Bedeutung |
| --- | --- |
| `hit` | Im fremdsprachigen Referenzfenster gibt es einen zeitlich passenden fremdsprachigen Vorschlag mit deutschem Text. |
| `falseAlarm` | Ein solcher Vorschlag liegt in einem Fenster ohne erwarteten Untertitel, auch bei Stille, Geräusch oder deutscher Rede über Lärm. |
| `review` | Mindestens eine passende Zeile erfordert eine Prüfung und kein vorrangiges Ergebnis liegt vor. |
| `miss` | Mindestens eine Zeile im fremdsprachigen Fenster wurde als deutsch eingestuft und kein vorrangiges Ergebnis liegt vor. |
| `correctGerman` | Im deutschen Fenster wurden alle passenden Zeilen als deutsch eingestuft. |
| `correctMusic` | Die passende Zeile wurde im Fenster für Gesang oder Instrumentalmusik als Musik eingestuft. |
| `dialogAsMusic` | Eine Zeile im Sprachfenster wurde als Musik eingestuft. |
| `musicAsGerman` | Eine Zeile im Musikfenster wurde als deutsche Rede eingestuft. |
| `correctSilence`, `correctNoise` | Eine explizite Markierung `silence` bzw. `noise` stimmt mit der Referenz überein. |
| `nonSpeechAsGerman` | In Stille oder Geräusch wurde deutsche Rede erkannt. Dabei entstand kein direkter Untertitel. |
| `dialogAsNonSpeech` | Im Sprachfenster wurde eine Zeile als Stille oder Geräusch markiert. |
| `wrongSound` | Stille, Geräusch oder Musik wurden untereinander verwechselt. |
| `noSpeech` | Keine zeitlich passende Zeile. Bei erwartetem Dialog als Auslassung untersuchen. Bei Geräusch und Stille fehlt ein positiver Klassenbeleg. |
| `errors` | Anzahl technischer Fehler bei Szenen oder im Lauf. Betroffene Szenen gesondert nachprüfen. |

Die Auswertung erfolgt pro Fenster. Seit der Erweiterung um Musik müssen sich Zeile und Referenzfenster mindestens 100 Millisekunden und mindestens um die Hälfte des kürzeren Intervalls überdecken. Ein kürzeres Fenster kann damit keinen Treffer erzielen. Die ursprüngliche Messreihe verlangte nur die relative Zeitüberdeckung.

Bei Mischfällen gilt die Reihenfolge `falseAlarm`, `dialogAsMusic`, `dialogAsNonSpeech`, `musicAsGerman`, `nonSpeechAsGerman`, `wrongSound`, `miss`, `review`, dann passende Entscheidungen. Vergleiche alle Einzelzeilen in `cueResults`. Ein Fenster zählt einmal, selbst wenn es mehrere Fehler enthält. `pendingRows` erfasst offene Zeilen auch außerhalb der Fenster. `auditHolds` erfasst negative Modellurteile unabhängig von Status und Lesewarnungen. Der Worker setzt solche Zeilen über `applyAudit` bereits auf `unclear`. Die isolierte Sperre schützt auch bei widersprüchlichen Prüfdaten.

Die aktuelle Analyse erzeugt keine eigenen Zeilenstatus `noise` oder `silence`. Die Auswertung unterstützt sie als explizite Prüfdaten und testet sie synthetisch. Der Sprachcode `zxx` und Hinweise wie „[Lärm]“ bleiben bei `unclear` zur Prüfung offen. Weder ein leerer Entwurf noch ein fehlender Sprachhinweis von YAMNet bestätigt die Geräuschklasse.

Bei laufendem lokalem Modell prüft `node tools/qa-challenge.mjs` zehn synthetische Übersetzungen in zwei Reihenfolgen. Es gelten dieselben Backend-Variablen wie beim Worker. Pro Reihenfolge erwartet der Test fünf Sperren und fünf akzeptierte Kontrollzeilen. Exitcode 2 bedeutet eine Abweichung. Das ist ein Texttest ohne Whisper und ohne Filmzugriff.

### Strenge Prüfung für Regressionstests

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json" --strict
```

| Exitcode | Aussage |
| --- | --- |
| 0 | Regulär lief der Test ohne technischen Fehler. Mit `--strict` bestand zusätzlich die automatische Prüfung. |
| 1 | Aufruf oder Verarbeitung fehlgeschlagen. Prüfe den Fehler, bevor du die Fälle fachlich bewertest. |
| 2 | Nur mit `--strict`. Abweichung, Mehrfachzuordnung, Vorschlag außerhalb aller Fenster, Lesewarnung, offene Zeile oder negatives Prüfurteil. |

`audioModelDigest` kennzeichnet die Gewichte der [Musikerkennung](MUSIC.md). Ein leerer Wert bedeutet einen Lauf ohne akustische Musikprüfung. `readingWarnings` enthält pro Szene die Zeilen-IDs und im Gesamtergebnis deren Anzahl. Sie zählen getrennt von `review`, weil auch echte Treffer für die verfügbare Zeit zu lang sein können. Ein technisch gültiges SRT beweist weder korrekte Übersetzung noch Lesbarkeit.

Die strenge Prüfung akzeptiert bei Fenstern und zugeordneten Zeilen nur `hit`, `correctGerman`, `correctMusic`, `correctNoise` und `correctSilence`. Auch leere Negativfenster lösen eine Nachprüfung aus. Technische Fehler haben in beiden Modi Vorrang. Der Exitcode ersetzt keine sprachliche Freigabe.

### Vergleich zweier Messberichte

Neuere Berichte enthalten zusätzlich die folgenden Felder. Bei älteren Läufen sind fehlende Werte unbekannt.

| Feld | Verwendung |
| --- | --- |
| `workerDigest` | SHA-256 der verwendeten `subtitle-queue.mjs`. Bei einem reinen Vergleich der Gruppengröße sollte der Wert gleich bleiben. |
| `batchSize` | Eingestellte Zahl der Audioabschnitte pro Whisper-Aufruf. Die letzte Gruppe kann kleiner sein. |
| `scoringVersion`, `byReference` | Ab Wertung 2 die Fenster je Referenzklasse und Ergebnis. `failed` zählt betroffene Fenster einer fehlgeschlagenen Szene, `totals.errors` technische Fehler je Szene oder Lauf. Fehlende Ergebnisse einer ausgewerteten Klasse zählen null. |
| `scenes[].reviewDigest` | SHA-256 über Zeitgrenzen, Original, Sprachhinweise, Einstufung, deutschen Text und Prüfgrund aller Zeilen. Laufpfade und Gruppen-IDs gehen nicht ein. |
| `scenes[].lines` | Anzahl aller Zeilen der Prüfliste, einschließlich deutscher und unklarer Zeilen. |
| `scenes[].outsideWindowDrafts` | Vorschläge ohne Zuordnung zu einem Referenzfenster. Jeden einzeln gegenhören. Auch ein echter, bisher unmarkierter Dialog kann darunter sein. |
| `scenes[].outsideWindowRows` | Nicht zugeordnete Zeilen aller Klassen mit ID, Einstufung und Zeitangaben. |
| `scenes[].multiWindowRows` | Zeilen, die mehreren Referenzfenstern zugeordnet wurden. Die Fensternummern beginnen bei 1. |
| `scenes[].partialWindowRows` | Zugeordnete Zeilen mit Zeit außerhalb aller Referenzfenster, einschließlich Lücken. `outsideMs` ist der gesamte Überhang in Millisekunden. Er dient der manuellen Zeitkontrolle und ändert allein den Exitcode nicht. |
| `scenes[].windows[].cueResults` | Einstufung, Ergebnis und Fensternummern je zugeordneter Zeile. Damit werden gemischte Ergebnisse sichtbar. |

Ein gleicher `reviewDigest` bestätigt nur die oben aufgeführten Zeilenfelder. Das Audit-Urteil gehört aus Gründen der Vergleichbarkeit mit älteren Berichten nicht dazu. Prüfe `auditHolds`, die einzelnen Urteile in der lokalen Prüfliste `review.json` und die Rückgabecodes zusätzlich. Eine identische Fehlübersetzung kann in beiden Läufen vorkommen. Für Aussagen über Qualität und Durchsatz außerdem Eingangston, Tonspur, Modellversion, Backend und Zeitfenster konstant halten.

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
