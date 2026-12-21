# Vom Filmordner zur deutschen Untertitelspur

```mermaid
flowchart TD
    A["Whisper-Monitor.cmd öffnen"] --> B["Filmlaufwerk wählen"]
    B --> C["Untertitel vorbereiten klicken"]
    B -. "Optional" .-> D["Einzelne Filme auswählen"]
    D --> C
    C --> E["Filme finden und Tonspur prüfen"]
    E --> F["Gesprochenes mit Filmzeiten aufschreiben"]
    F --> G["Fremdsprachige Stellen ins Deutsche übersetzen"]
    G --> H["Zeitmarken prüfen und Ergebnisse speichern"]
    H --> I{"Was hat der Lauf ergeben?"}
    I -->|"Vorschläge oder offene Stellen"| J["Nächsten Entwurf prüfen klicken"]
    I -->|"Keine Vorschläge oder vorhandene Spur"| K["Status dokumentieren"]
    I -->|"Film nicht fertig verarbeitet"| L["Hinweis beim Film lesen"]
    J --> M["Original und Deutsch vergleichen"]
    M --> N["Bei Bedarf Text ändern oder Film öffnen"]
    N --> O["Für Jellyfin freigeben und bestätigen"]
    O --> P["Untertitel ablegen und Freigabe protokollieren"]
    F -. "Anhalten" .-> Q["Fertige Abschnitte behalten"]
    G -. "Anhalten" .-> Q
    Q --> R["Untertitel weiter vorbereiten klicken"]
    R --> F
    F -. "Diesen Film überspringen" .-> S["Auswahl merken und mit dem nächsten Film weitergehen"]
    Q -. "Diesen Film überspringen" .-> S
```

### Was das Fenster zeigt

| Bereich | Was du dort siehst |
| --- | --- |
| Aktueller Schritt | Welcher Film gerade bearbeitet wird, was der PC damit macht und wie viele Filme bearbeitet sind. |
| Filmliste | Filme, die warten, fertig zur Prüfung sind, eine vorhandene deutsche Spur haben oder einen Fehler melden. |
| Film prüfen | Gesprochener Wortlaut, deutscher Vorschlag und Filmzeit. Den Filter auf unklare Stellen setzen, um gezielt gegenzuhören. |
| Untertitel bearbeiten | Den deutschen Entwurf korrigieren. Änderungen werden beim Wechsel zu einem anderen Film gespeichert. |
| Was passiert gerade? | Zeitgestempelter Ablauf vom Einlesen bis zur fertigen Prüfliste. Die vollständige Textdatei liegt unter `runs/monitor`. |
| Laufwerksübersicht | Erfasste und transkribierte Filme, erkannte Zeilen, Vorschläge, unklare Stellen, Fehler und Freigaben. Übersicht und Filmprotokoll sind als CSV verfügbar. |

Beim Start entsteht kein Untertitel in Jellyfin. Erst die Freigabe legt die geprüfte SRT neben den Film. Whisper und die Übersetzung laufen auf diesem PC.

Wenn du einen Film bereits kennst und weißt, dass er keine fremdsprachigen Stellen enthält, kannst du ihn auslassen. **Diesen Film überspringen** merkt sich die konkrete Filmdatei. Beim nächsten Start bleibt sie ausgelassen. **Film wieder einreihen** nimmt die Ausnahme zurück. Ein Film mit deutscher Haupttonspur bleibt grundsätzlich ein Kandidat, weil darin einzelne Dialoge fremdsprachig sein können.

Whisper lädt das Modell einmal pro Gruppe von bis zu acht Abschnitten. **Anhalten** behält alle fertigen Abschnitte. Beim Fortsetzen verarbeitet die Warteschlange nur die fehlenden. Läuft gerade eine Übersetzung, speichert der Monitor diesen Block nach ihrer Rückkehr.
