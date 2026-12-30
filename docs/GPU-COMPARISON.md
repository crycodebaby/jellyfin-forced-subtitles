# Vergleichsplan für Vulkan und CUDA

A bezeichnet Whisper über Vulkan, B dasselbe Whisper über CUDA. Auf Basis von `6927124` ist nur A belegt. Worker und Benchmark prüfen eine Vulkan-Meldung. Das Feld `backend` im Auftrag bezeichnet den Übersetzer. Der aktuelle Durchsatztest mit der mitgelieferten Sprachprobe misst nur Whisper. Der Vergleich mit B bleibt offen.

## Eingaben und Nachweise

- Isolierte Testkopien, identische PCM-Bytes, bestätigte Haupttonspur, identische Kanalwahl und Zeitbasis. Tonspurwahl vor dem Monomix separat prüfen. Gewichte, Quantisierung und Version von whisper.cpp müssen übereinstimmen. Fehlt der Quellbeleg des vorhandenen Builds, diesen als bisherige Referenz getrennt führen. Kein direkter Vergleich unterschiedlicher Decoder.
- Der geplante Adapter erhält Backend, geprüfte Programmdatei, Modell, Sprache, Threads, Sampling, Beam, Kontext, Segmentierung und Wortzeiten explizit. Er liefert normierte Zeilen, Zeitmarken, tatsächlich verwendetes Backend, Laufzeiten und Fehlerstatus. Wirksame Voreinstellungen auf Gleichheit prüfen. Programm-, Bibliotheks-, Modell- und Audiohashes festhalten. Pro Test eigene leere Ergebnisordner. Bereits berechnete Ergebnisse können einen GPU-Aufruf vollständig überspringen.
- Backendmeldung und tatsächliche Arbeit auf derselben physischen GPU über Prozesslast und Speicherbelegung bestätigen. Keine Gerätekennungen speichern. Unbestätigte Zuordnung, CPU-Ausweichbetrieb, fehlendes Backend, ungleiche Eingaben, unzulässige Fremdlast oder Speicherfehler machen den Versuch ungültig. Fehlende Messwerte als unbekannt führen. Keine Installation oder Umstellung im Messlauf.

## Versuchsreihen

Vorab für jede Quelle die erwarteten Aussagen und Negativbereiche nach Gehör und Bild einfrieren. Als unabhängige Kontrolle eine getrennte Tonquellengruppe zurückhalten. Für Abschnittsgruppen 1, 4, 8 und 16 jeweils einen Kaltstart und mindestens fünf Wiederholungen mit warmem Dateisystem und erneut leerem Ergebnis-Cache vorsehen. Modellneustarts getrennt erfassen. Filmzahl je Auftrag konstant halten.

| Frage | Aufbau | Auswertung |
| --- | --- | --- |
| Welcher Einzelaufruf ist schneller? | A und B einzeln auf derselben GPU, Reihenfolge je Wiederholung wechseln. Keine parallelen Prozesse. | Je Quelle und Gruppengröße paarweise Laufzeit und Qualität vergleichen. |
| Was gewinnt ein zweiter Durchgang? | A+A, B+B, A+B und B+A jeweils **seriell** auf identischem Ton und Kontext. Zwei vollständige, frische Decodes. | Widersprüche, gemeinsame Fehler und Zusatznutzen gegenüber dem ersten Durchgang. |
| Was bewirkt veränderter Kontext? | Dieselben seriellen Paare mit einem neu zentrierten Viersekundenfenster im zweiten Durchgang. Dieselbe vorab definierte Kandidatenliste verwenden, auch verpasste Referenzstellen separat prüfen. | Gegen den identischen Zweitpass vergleichen. Ergebnisse des ersten Durchgangs unverändert behalten und neu verlorene Wortteile zählen. |
| Was bewirkt Konkurrenz um die GPU? | Getrennter Lastversuch mit zwei parallelen Prozessen je Paar A+A, B+B oder A+B. Für A+B beide Startreihenfolgen sowie synchronen Start kontrollieren. Ein Lastfall zur Zeit, getrennte Ausgaben, gleiche Arbeit wie im seriellen Paar. | Gesamtdauer beider Aufträge, Verzögerung je Prozess, RAM, VRAM, Abbrüche und veränderte Ausgaben gegenüber dem jeweiligen seriellen Paar. Diese Werte nicht für das Einzeltempo verwenden. |

Die parallele Lastprobe setzt ausreichenden Speicher und einen reservierten Versuchszeitraum voraus. Sie ist kein Teil der seriellen Geschwindigkeitsmessung. Bei einem Fehler nur die eigenen Testprozesse beenden, beide Ausgänge sichern und die Ursache vor einer Wiederholung klären.

## Entscheidung

Pro notwendiger Äußerung getrennt zählen, was beide Durchgänge korrekt treffen, beide übersehen, nur einer erkennt oder beide falsch wiedergeben. Sprach-, Sinn- und Zeitfehler, zusätzliche Zeilen, offene Fälle und Ausfälle einbeziehen. Übereinstimmung desselben Modells über zwei Backends ersetzt keine unabhängige Hörreferenz. Die v3-Wertung misst Technik. Für Bedeutung und Nutzen gilt der [Blindtest](BLINDTEST.md).

Wandzeit für Tonvorbereitung, Modellstart, Erkennung, Gegenprüfung, Übersetzung und Ausgabe sowie Filmminuten je Rechenminute für die gesamte Verarbeitung angeben. Arbeitsspeicher, Grafikspeicher, CPU, Wartezeiten, Median und Streuung je Reihe ausweisen. Keine Übernahme bei verlorener notwendiger Aussage, ungeklärter Verschlechterung oder einem Vorteil innerhalb der Messstreuung. Bei nicht vergleichbaren Voraussetzungen bleibt Vulkan die Referenz.
