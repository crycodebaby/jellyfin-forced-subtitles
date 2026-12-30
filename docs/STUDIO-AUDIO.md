# Whisper Studio · Kontrollmessung am 30. Dezember 2026

## Ergebnis der Entwicklungsprobe

Der zweite Entwurf hielt alle drei reinen Fehlalarme zurück. Die Zahl der in Negativbereiche ragenden Vorschläge sank von sieben auf einen. Gleichzeitig stieg die ungedeckte Referenzzeit von 23.800 auf 38.330 ms. Die zusätzlichen 14.530 ms enthalten eine vollständig zurückgestellte Sprachprobe. Damit ist eine allgemeine Verbesserung der Filmqualität offen. Keine Übernahme ins Produktionsverfahren.

## Vergleich auf denselben Eingaben

Windows, Node 24, FFmpeg, Whisper large-v3-turbo-q5_0 mit Vulkan und YAMNet. Die 20 Szenen liefen vollständig mit 38 GPU-Gruppen. Die Modellliste, deutsche Übersetzung und Auditantworten waren bewusst großzügig simuliert. Beide Varianten verwenden dieselbe ursprüngliche Erkennung. Die zweite Variante bekommt nur Workerzeilen und akustische Messwerte. Die Referenz wird vor der Erkennung fixiert und erst bei der Auswertung verwendet.

Die elf Sprachfenster sind Platzierungen derselben elfsekündigen Sprachdatei, mit 474.620 ms zusätzlicher Negativzeit. Eine Dateigrenze kann vor oder hinter der hörbaren Wortgrenze liegen. Die Lücke zählt Millisekunden dieser technischen Referenz, die kein direkter Vorschlag abdeckt. Sie misst keinen nachgewiesenen Wortverlust. Ein Bindestrich bedeutet keine notwendige Äußerung bzw. kein zuordenbarer direkter Beginn.

| Fall | Direkt | Fehlalarme | Übergriffe | Zurückgestellt | Direkte Warnungen danach | Startabweichung ms | Lücke ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 | 0 → 0 | 600 → 600 |
| 2 | 1 → 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 | 0 → 0 | 600 → 600 |
| 3 | 1 → 1 | 0 → 0 | 0 → 0 | 1 → 1 | 0 | 0 → 0 | 600 → 600 |
| 4 | 1 → 0 | 1 → 0 | 0 → 0 | 0 → 1 | 0 | – → – | – → – |
| 5 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 0 | – → – | – → – |
| 6 | 1 → 0 | 1 → 0 | 0 → 0 | 0 → 1 | 0 | – → – | – → – |
| 7 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 0 | – → – | – → – |
| 8 | 2 → 2 | 0 → 0 | 1 → 0 | 1 → 1 | 1 | -15000 → 340 | 1000 → 1340 |
| 9 | 1 → 0 | 1 → 0 | 0 → 0 | 0 → 1 | 0 | – → – | – → – |
| 10 | 0 → 0 | 0 → 0 | 0 → 0 | 3 → 3 | 0 | – → – | – → – |
| 11 | 1 → 1 | 0 → 0 | 0 → 0 | 1 → 1 | 0 | 590 → 590 | 1220 → 1220 |
| 12 | 2 → 1 | 0 → 0 | 2 → 0 | 2 → 3 | 1 | -2120 → 320 | 0 → 2120 |
| 13 | 1 → 1 | 0 → 0 | 1 → 0 | 1 → 1 | 1 | -15390 → 350 | 4390 → 4740 |
| 14 | 1 → 1 | 0 → 0 | 1 → 0 | 1 → 1 | 1 | -15390 → 350 | 4390 → 4740 |
| 15 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 0 | – → – | – → – |
| 16 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 0 | – → – | – → – |
| 17 | 1 → 1 | 0 → 0 | 1 → 1 | 2 → 2 | 1 | -5830 → 370 | 0 → 370 |
| 18 | 0 → 0 | 0 → 0 | 0 → 0 | 3 → 3 | 0 | – → – | 11000 → 11000 |
| 19 | 1 → 0 | 0 → 0 | 1 → 0 | 1 → 2 | 0 | -1740 → – | 0 → 11000 |
| 20 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 0 | – → – | – → – |
| Gesamt | 15 → 10 | 3 → 0 | 7 → 1 | 26 → 31 | 5 | | 23800 → 38330 |

- **1–8** wiederholen die [Ausgangsfehler](SCENE-RESULTS.md#technische-gegenprobe-der-wertung-v3) einschließlich Schwellen, Rauschen und versetztem Spracheinsatz. Ein erster Versuch mit bloßer Rückstellung ließ bei Fall 8 noch 8.000 ms offen. Die vorgeschlagene Korrektur von 0 auf 15.340 ms bleibt prüfpflichtig. Der andere überlappende Abschnitt bleibt erhalten.
- **9–12** waren unabhängig erstellte Varianten, vor dem ersten Vergleich zurückgehalten. Bei Fall 12 verließ ein am Ende zu langer Vorschlag den direkten Entwurf. Die Lücke vergrößerte sich auf 2.120 ms.
- **13–16** prüfen leise Sprache mit und ohne Störimpuls sowie denselben Impuls und elf Sekunden lautes Rauschen allein. Eine Zwischenfassung ließ in Fall 14 die gesamte Sprachprobe offen, weil der erste Ausschlag vor der Sprache lag. Die neue Regel sucht anhaltenden Kontrast nahe dem Sprachhinweis und verlangt Energie in zwei getrennten Zeitabschnitten. Ohne und mit frühem Impuls wird 15.740 ms vorgeschlagen. Die künstliche Sprachdatei beginnt bei 15.390 ms.
- **17–20** waren bis zum Einfrieren der letzten Erzeugerversion unbekannt. In Fall 17 verbleiben 370 ms Übergriff am Ende. In Fall 18 verhinderte der Worker schon vorher jeden direkten Vorschlag bei einem Störimpuls über dem Beginn. In Fall 19 deckte der erste Entwurf das ganze Sprachfenster ab, reichte aber 9.260 ms darüber hinaus. Die neue Fassung stellt die ganze Zeile zurück. Für eine Endkorrektur fehlen belastbare Wortgrenzen. In Fall 20 lag nur das laute Störsignal vor.

Alle 41 Workerzeilen blieben erhalten. Fünf der zehn direkten Vorschläge tragen jetzt eine Zeitwarnung. Neben den 31 zurückgestellten Zeilen erfordern auch die direkten Vorschläge eine menschliche Entscheidung. Die Zahl auffälliger Zeilen stieg von 26 auf 36. Zeitaufwand in Minuten wurde nicht gemessen. Keine Prüfstufe bestätigte eine Bedeutung. Die v3-Wertung blieb vor und nach der Änderung bei Code 2 und null strengen Treffern. Von elf Referenzen endeten sieben mit Prüfbedarf und vier mit Abweichungen. Die zusätzlichen Prüfungen können vor der Transkription verlorene Äußerungen nicht nachträglich erkennen.

## Warum ein Pegelsprung nicht genügt

Die Folgestufe verarbeitet 28,8 Sekunden pro Kern mit Randkontext. Die ausgewählte Tonspur wird mit 16 kHz und einem Kanal ausgewertet. YAMNet-Fenster von 960 ms überlappen sich. Die zugeordneten, nicht doppelt gezählten Zeitabschnitte schätzen den Anteil mit Sprachwert ab 0,42. Fehlen verlässliche Daten oder ist weniger als die Hälfte des vorgeschlagenen Intervalls gestützt, bleibt der Vorschlag offen. Es gibt keine pauschale Mindestwortlänge.

Ein neuer Beginn benötigt mindestens 1.920 ms Vorlauf, bestätigten Wortlaut aus dem Worker, Wortkonfidenz ab 0,70, einen stabilen Vorlaufpegel und deutliche Sprachaktivität. Der Effektivwert in 20-ms-Schritten muss nahe dem Sprachhinweis in zwei getrennten Zeitbereichen mehrfach auf mehr als das Dreifache des Grundpegels steigen. Ein 60-ms-Effekt allein reicht nicht aus. Die ursprüngliche Zeit bleibt sichtbar. Ein Zeitvorschlag ist kein automatischer Nachweis einer Wortgrenze.

Die Szenen 15, 16 und 20 erreichten die neue Prüfung nicht mit direkten Workerzeilen. Deshalb wurde zusätzlich je ein absichtlich plausibler künstlicher Vorschlag genau in den lauten Abschnitt gesetzt. Alle drei hatten null gestützte Millisekunden und blieben zur Prüfung ohne Zeitverschiebung. Diese drei Zusatzproben sind in den Summen nicht enthalten.

Die unabhängigen 23 Regelproben verwendeten konstruierte Akustikwerte. Alle sieben vorgesehenen direkten Vorschläge blieben erhalten, darunter 200 ms, nichtlateinische Schrift und Sprache vor Musik. 16 Fälle blieben mit Grund offen. Die echte Erkennung deutscher oder fremdsprachiger Kurzantworten unter Gesang, Sprachwechsel in derselben Zelle und die Bedeutung einer echten Übersetzung bleiben unbewiesen. Das zweite Whisper-Fenster und die beiden YAMNet-Auswertungen teilen Modelle mit der Erstprüfung. Auch die kontrollierten Tonvarianten sind keine unabhängigen Filmstichproben.

## Reproduktion im isolierten Arbeitszweig

```powershell
$env:JFS_FFMPEG_DIR = Split-Path (Get-Command ffmpeg.exe).Source -Parent
node tools/scene-controls.mjs --studio-vulkan-simulated
Get-FileHash -LiteralPath (Join-Path $versuchsordner 'studio-comparison.json')
node tools/studio-replay.mjs $versuchsordner $vorherGesicherterHash
```

Der Kontrolllauf braucht eine freie GPU und die bereits vorhandenen lokalen Komponenten. Den ausgegebenen Versuchsordner verwenden. Den SHA-256 direkt nach der Erfassung getrennt vom veränderlichen Ordner sichern. Später den vorher gesicherten Wert verwenden. Das Replay liest keine Audiodateien. Es vergleicht Eingaben, beide v3-Berichte, Akustikdaten und jedes neu erzeugte Zeilen- und SRT-Ergebnis. Bei bekanntem negativem Qualitätsurteil ist Code 2 auch nach erfolgreicher Wiederholung richtig. Code 1 bedeutet technische Störung.

| Beleg des letzten Laufs | SHA-256 |
| --- | --- |
| Referenz | `ed9b00e98e1ade2f2d268b3029cf6689c3741cfbe910b57a8687fdd7db0c7dd4` |
| Erzeugung aus Akustik, Signalen und Sprache | `95d83310b9960b47a12c8dd481a1b1acf5311efa40e76e232c578b005bd6db62` |
| Vergleich mit Eingabe- und Inventarhashes | `5aa714a8793b97c66a4f7fde93e7e962a471b6f9dc6887e6997bf6df9362b51d` |

Jeder Neulauf hat eigene Pfade und deshalb einen eigenen Vergleichshash. Die bisherige Option `--vulkan-simulated` vergleicht weiterhin mit dem unveränderten Worker-Hash aus `6927124` und bricht auf dem MED-Stand mit Code 1 ab. Die gesonderte Studio-Option prüft den vollständigen Worker aus `fb25a1d` und zusätzlich den früheren Hash nach Herausnahme der zwei MED-Exporte aus der Prüfkopie im Speicher. Die zentrale Gegenprobe berücksichtigt diese Exporte bereits. Der Worker selbst blieb für diesen Versuch unverändert.
