# Projektziel für Jellyfin Forced Subtitles

Ein ausgewähltes Laufwerk mit über 1.000 Filmen lokal bis zur manuellen Freigabe verarbeiten. Fremdsprachige Dialoge in deutschen Tonspuren erkennen, zeitgenau transkribieren und als deutsche Untertitel entwerfen. Nur nach ausdrücklicher Freigabe eine Filmdatei um eine separate Untertitelspur ergänzen.

## Abnahmekriterien in Prioritätsreihenfolge

1. Erkennung mit dem bestehenden Whisper large-v3-turbo-q5_0 prüfen. Bei markierten Sprachwechseln auch kurze Dialoge und Abschnittsgrenzen auswerten. Verpasste Dialoge, Fehlalarme und unklare Fälle getrennt zählen.
2. Durchsatz auf identischem Material in Filmminuten pro Rechenminute messen. Optimierungen nur übernehmen, wenn die Erkennungsqualität erhalten bleibt.
3. Mehr als 1.000 Filme erfassen und jeden Eintrag nachvollziehbar abschließen oder als offen kennzeichnen. Nach Unterbrechungen gültige Zwischenergebnisse wiederverwenden. Vorhandene Untertitel schützen.
4. Im Monitor Laufwerk, Betriebsart, aktuellen Schritt, Fortschritt, fertige Filme und Handlungsbedarf auch nach Neustart korrekt anzeigen. Start aus sauberer Installation testen.

Entwicklung und Tests erfolgen isoliert. Eine simulierte Übersetzung oder eine reine Dateizählung reicht für die Gesamtabnahme nicht aus.
