# Änderungen

## Zusammenführung vom 30. Dezember 2026

- Die Startprüfung prüft das Whisper-Modell und die lokale Modellliste. Der Aufruf mit `--tools-only` funktioniert ohne laufenden Übersetzungsdienst.
- Automatik und Einzelaufträge lehnen gemeldete Remote-Modelle ab. Ein Fehler eines laufenden Dienstes startet keine zweite Ollama-Instanz.
- Die Windows-Prüfungen decken den Wiederanlauf bei gesperrten Dateien, die getrennte Fortschrittsanzeige und die Verarbeitung unsicherer Übersetzungen ab.

## Windows-Beta vom 21. Dezember 2026

### Automatik fortsetzen

- Sprach- und Bedeutungsprüfung laufen als reguläre Schritte der Automatik. Der Monitor zeigt bei Abbrüchen getrennt, wie viele Filme offen und wie viele fehlgeschlagen sind.
- Der Fehlerzähler filtert die Liste. Beim Neustart kommen zuvor fehlgeschlagene Filme zuletzt.
- Fehlende Dauer bei einzelnen Whisper-Wörtern führt zu einer Hörposition für die manuelle Prüfung. Der Film läuft weiter. Umgekehrte oder ungültige Zeitstempel bleiben Fehler.

### Für den ersten Start

- Die [Einrichtung](README.md#einrichtung) erklärt Downloads, lokale Übersetzung und die optionale Musikerkennung. Das Setup prüft auch bereits vorhandene Whisper-Dateien. Falls PowerShell eine Datei nicht laden kann, versucht es Node.js mit denselben Prüfsummen.
- **Nur Filme zählen** zeigt vor dem Start, welche Titel die Automatik im Ordner und seinen Unterordnern findet.
- Die Oberfläche zeigt Fortschritt, offene Prüfungen und Fehler pro Film. Nach einer Pause nutzt die Automatik gültige Zwischenstände derselben Projektkopie.

### Erkennung und Freigabe

- Bei unsicherer Sprachwahl prüft Whisper geeignete Abschnitte mit kurzen Hörfenstern erneut. Die optionale YAMNet-Analyse markiert Musik und Gesang.
- Ein zweiter Durchgang des lokalen Sprachmodells vergleicht erkannte Dialoge und Übersetzungen. Unsichere Zeilen bleiben in der Prüfliste. Die Prüfung kann Bedeutungsfehler übersehen.
- Der Monitor zeigt Originaltext und bearbeitete Untertitel nebeneinander. Bestätige jede relevante Stelle mit **Strg+Enter**. Auch Ergänzungen, geänderte Zeitmarken und bewusste Auslassungen brauchen eine Entscheidung.
- Die Freigabe prüft die bestätigte Fassung, die Zuordnung zum Film und vorhandene Untertitel. Eine separate SRT-Datei entsteht erst nach Bestätigung.

### Wechsel von einer älteren Version

Installiere die Beta in einem eigenen Ordner. Bewahre die bisherige Kopie mit ihren Entwürfen und Zwischenständen auf. Eine allein abgelegte Freigabe-SRT reicht für den Kommandozeilenaufruf nicht mehr aus. Der [Prüfvermerk](WORKFLOW.md) ist auch dort erforderlich.

[Testergebnisse und Grenzen](docs/SCENE-RESULTS.md#bedeutungsprüfung-und-sprachwahl-am-21-dezember-2026) · [Testplan](docs/TESTING.md)
