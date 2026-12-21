# Automatik für große Filmbibliotheken

Wähle ein Laufwerk oder einen Filmordner einmal aus. Die Automatik soll über 1.000 Filme finden, die Haupttonspur auswerten, fremdsprachige Dialoge ins Deutsche übertragen und Entwürfe mit Zeitmarken zur Prüfung vorlegen. Nur die ausdrückliche Freigabe darf eine SRT neben dem Film erzeugen.

## 1. Erkennungsqualität

- Whisper Large V3 Turbo Q5_0 mit Vulkan beibehalten. Originaltext, Sprache, Zeitmarken und Übersetzung gemeinsam prüfen.
- Kurze Einwürfe von einer bis fünf Sekunden, Sprecherwechsel an Abschnittsgrenzen, Musik, Stille und rein deutsche Kontrollszenen getrennt bewerten.
- An markierten Referenzszenen ausgelassene, doppelte und frei erfundene Zeilen zählen. Unklare Stellen kenntlich machen. Ein leeres Ergebnis beweist keine vollständige Erkennung.

## 2. Leistung und Sicherheit

- Gruppengrößen 1, 4, 8 und 16 mit derselben Auswahl vergleichen. Filmminuten je Echtzeitminute, RAM, VRAM und Fehler einschließlich Übersetzung messen.
- Vor der Analyse lokale Programme, Modell und Übersetzungsdienst prüfen. Bei unzureichendem Speicher oder fehlendem Laufwerk verständlich anhalten.
- Nach Abbruch nur fehlende oder beschädigte Abschnitte erneut berechnen. Änderungen an der Quelldatei und am Ziel vor jeder Freigabe prüfen.
- Mit 1.001 synthetischen Filmdateien, ungültigen Pfaden, Doppelstarts, defekten Dateien und unterbrochenen Modellaufrufen testen. Keine privaten Daten in Testberichten.

## 3. Bedienung und Freigabe

- Auswahl und Vorschau vor dem Start zeigen. Während der Verarbeitung aktuellen Film, Arbeitsschritt, verbleibende Filme und Handlungsbedarf anzeigen.
- Anhalten, Fortsetzen und Prüfung müssen auch nach einem Neustart nachvollziehbar sein.
- Vor einer stabilen Veröffentlichung einen langen Testlauf mit freigegebenen Beispieldaten und echter lokaler Übersetzung durchführen. Prüfergebnisse und bekannte Grenzen dokumentieren.

Dieser Entwicklungszweig stellt die Startprüfung für die Integration bereit. Die Automatik ist hier noch nicht vollständig enthalten.
