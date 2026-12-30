# Einstieg für Entwicklungsagenten

Arbeite in einer separaten Windows-Projektkopie. Nutze für Tests ein eigenes Arbeitsverzeichnis mit eigenem `runs/` und temporären Mediendateien. Bestehende Installationen und pausierte Warteschlangen bleiben unangetastet. Verwende weiterhin ggml-large-v3-turbo-q5_0.bin.

## Kontext gezielt laden

1. Lies [Ziel und Prioritäten](GOAL.md), prüfe `git status --short` und ordne fremde Änderungen zu. Der Arbeitsbaum kann parallele Arbeit enthalten.
2. Lies den passenden Abschnitt der [Architektur](docs/ARCHITECTURE.md) und den zugehörigen Test. Für Bedienfragen ist [WORKFLOW.md](WORKFLOW.md) maßgeblich.
3. Nutze [Testplan](docs/TESTING.md) und [Übergabe](docs/HANDOFF.md) für offene Nachweise. Halte den letzten verifizierten Stand und verbleibende Risiken dort aktuell. Prüfe Abweichungen direkt im Code.

| Aufgabe | Einstieg | Erster Test unter `tests/` |
| --- | --- | --- |
| Sprachwechsel, Timing, Übersetzung | `subtitle-queue.mjs`, ab `reconcile` | `quality.test.mjs`, `translation.test.mjs` |
| Reale Filmszenen | `tools/scene-test.mjs`, [Bewertungsplan](docs/EVALUATION.md) | `scenes.test.mjs`, dann [lokale Referenzfenster](docs/TESTING.md#referenzfenster-auswerten) |
| Suche, Stopp, Wiederanlauf | `auto.mjs`, `runQueue` in `subtitle-queue.mjs` | `auto.test.mjs` |
| Freigabe und Dateischutz | `publish`, `Test-FilmSubtitles.ps1` | `safety.test.mjs` |
| Übergabe an den Media Server im Test | [Ablauf](docs/ARCHITECTURE.md#freigegebene-untertitel-im-lokalen-test), `tools/media-handoff.mjs` | `media-handoff.test.mjs` |
| Monitor und Filmauswahl | `whisper-library.ps1`, `whisper-monitor.ps1` | `monitor.test.mjs`, `queue.test.mjs`, `safety.test.mjs` |
| Startprüfung und Modellliste | `doctor.mjs`, `checkInstallation` und `listLocalModels` in `subtitle-queue.mjs` | `doctor.test.mjs` |
| Einrichtung und SRT-Validierung | `Setup.ps1`, `Test-FilmSubtitles.ps1` | `release.test.mjs` |
| Auswertung von Messreihen | `Benchmark.ps1` | `benchmark.test.mjs` |
| GPU und Zwischenspeicher | `transcribeGroup`, `Benchmark.ps1` | `pipeline.test.mjs` |

## Grenzen und Übergabe

- Keine automatische Veröffentlichung. Ändere weder Originalvideo noch vorhandene Untertitel in produktiven Ordnern. Nutze für Freigabetests ausschließlich temporäre Testdateien.
- Kein echter Bibliotheks-Scan als Test. Nutze für die Jellyfin-Auswahl eine prozesslokale Variable `JFS_MOVIES`. Die Automatik nimmt ihren eigenen Ordnerparameter entgegen. Eine Umgebungsvariable allein isoliert weder den Automatikordner noch die Zustandsdateien.
- Keine Mediendateien, Transkripte, Modellgewichte, Rohprotokolle, lokalen Filmpfade oder Screenshots der privaten Bibliothek versionieren. Lies unter `runs/` nur gezielt Daten des eigenen Tests.
- Prüfe Änderungen an Modellaufrufen und Cacheformaten gegen gespeicherte Ergebnisse. Veraltete Entscheidungen dürfen eine korrigierte Analyse nicht unterdrücken. Erhalte manuelle Fassungen.
- Vor der Übergabe `node --test "tests/*.test.mjs"`, `git diff --check` und `git status --short` ausführen. Für neue Dateien mit `git check-ignore -v <Pfad>` die Positivliste prüfen. Nenne fehlende Komponenten, übersprungene Tests und simulierte Schritte ausdrücklich.
