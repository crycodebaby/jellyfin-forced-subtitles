# Projektziel für Jellyfin Forced Subtitles

Ein ausgewähltes Laufwerk mit über 1.000 Filmen lokal bis zur manuellen Freigabe verarbeiten. Fremdsprachige Dialoge in deutschen Tonspuren erkennen, zeitgenau transkribieren und als deutsche Untertitel entwerfen. Nur nach ausdrücklicher Freigabe eine Filmdatei um eine separate Untertitelspur ergänzen.

## Abnahmekriterien in Prioritätsreihenfolge

1. Erkennung mit dem bestehenden Whisper large-v3-turbo-q5_0 prüfen. Bei markierten Sprachwechseln auch kurze Dialoge und Abschnittsgrenzen auswerten. Verpasste Dialoge, Fehlalarme und unklare Fälle getrennt zählen.
2. Durchsatz auf identischem Material in Filmminuten pro Rechenminute messen. Optimierungen nur übernehmen, wenn die Erkennungsqualität erhalten bleibt.
3. Mehr als 1.000 Filme erfassen und jeden Eintrag nachvollziehbar abschließen oder als offen kennzeichnen. Nach Unterbrechungen gültige Zwischenergebnisse wiederverwenden. Vorhandene Untertitel schützen.
4. Im Monitor Laufwerk, Betriebsart, aktuellen Schritt, Fortschritt, fertige Filme und Handlungsbedarf auch nach Neustart korrekt anzeigen. Start aus sauberer Installation testen.

## Abnahme vor einer stabilen Veröffentlichung

- An markierten Stellen Einwürfe von einer bis fünf Sekunden, Sprecherwechsel an Abschnittsgrenzen, Musik, Stille und rein deutsche Kontrollszenen getrennt bewerten. Fehlende, doppelte und erfundene Zeilen zählen.
- Für dieselben Ausschnitte 1, 4, 8 und 16 Audioabschnitte pro Whisper-Aufruf vergleichen. Durchsatz, RAM, VRAM und Übersetzungsfehler festhalten. Die Automatik übergibt unabhängig davon bis zu acht Filme je Auftrag.
- Mit 1.001 synthetischen Filmdateien die Ordnersuche, Ausgabe und Wiederaufnahme prüfen. Fehlende Laufwerke, knappen Speicher, Doppelstarts, defekte Dateien und unterbrochene Modellanfragen getrennt testen.
- Einen längeren Durchlauf mit freigegebenen Beispieldaten und echter lokaler Übersetzung auswerten. Vor der manuellen Freigabe den Zustand von Quelle und Ziel prüfen. Redaktionelle Änderungen erhalten.

Entwicklung und Tests erfolgen isoliert. Die bestehende Installation und pausierte Aufträge bleiben unangetastet. Eine simulierte Übersetzung oder eine reine Dateizählung reicht für die Gesamtabnahme nicht aus.
