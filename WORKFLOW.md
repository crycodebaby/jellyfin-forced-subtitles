# Vom Filmordner zur deutschen Untertitelspur

[Einrichtung](README.md#einrichtung) · [Fehlersuche](README.md#fehlersuche) · [Entwicklung](AGENTS.md)

Öffne **Whisper-Monitor.cmd**. Ein Entwurf bleibt im Projektordner. Erst wenn du die Freigabe bestätigst, legt das Programm eine separate SRT-Datei im Filmordner an.

## Einen Ordner automatisch vorbereiten

1. Wähle in **Automatik** mit **Ordner wählen…** den kleinsten passenden Ordner. Der Suchlauf erfasst auch Unterordner. **Nur Filme zählen** öffnet eine schreibgeschützte Vorschau. Darin kannst du weder Entwürfe bearbeiten noch Untertitel freigeben.
2. Prüfe, ob der angezeigte Pfad stimmt. **Automatik starten** beginnt die Analyse der ausstehenden Filme. Der Monitor zeigt den aktuellen Schritt und die Filmliste.
3. Nutze **Anhalten**, falls du den Rechner anderweitig brauchst. Warte, bis der Monitor die Pause bestätigt. Ein laufender Verarbeitungsschritt kann noch Zeit benötigen.
4. Nach einem Neustart zeigt **Letzten Lauf anzeigen** den gespeicherten Stand. Kontrolliere den Ordner und wähle **Fortsetzen**. Die Anwendung prüft die Filmdateien erneut und nutzt passende Zwischenergebnisse.

### Wenn ein Film hängen bleibt

Lass den Ordner ausgewählt und klicke auf **Fortsetzen**. Bereits erledigte Filme werden anhand ihrer gespeicherten Ergebnisse geprüft. Offene Filme kommen zuerst, frühere Filmfehler zuletzt. Klicke oben auf den Zähler mit der Fehlerzahl, um die betroffenen Titel zu sehen. Ein zweiter Klick zeigt wieder alle Filme. Alternativ nutze den Filter **Probleme**.

Die Automatik prüft unsichere Sprachwechsel und Übersetzungen während des Laufs. Eine Zeitmarke ohne Dauer kann eine Hörposition zur Prüfung erzeugen. Sie wird nicht automatisch als Untertitel übernommen. Bei acht aufeinanderfolgenden Filmfehlern oder einem ungültigen Warteschlangenstatus hält das Programm zum Schutz des Laufs an.

## Einzelne Titel aus Jellyfin

Wechsle zur **Jellyfin-Auswahl** und wähle das Laufwerk. Mit **Einzelne Filme auswählen…** begrenzt du die Analyse auf markierte Titel. **Untertitel vorbereiten** kann dagegen die erkannten Filmordner des ganzen gewählten Laufwerks umfassen.

Nach einer Pause kannst du über **Untertitel weiter vorbereiten** die gespeicherte Auswahl fortsetzen. Fehlt die frühere Auswahl, markiere die gewünschten Filme erneut.

**Diesen Film überspringen** merkt sich eine Ausnahme für die konkrete Filmdatei. **Film wieder einreihen** nimmt die Ausnahme zurück. Diese Schaltflächen gibt es in der Jellyfin-Auswahl. Eine deutsche Haupttonspur allein sagt wenig darüber aus, ob einzelne Dialoge fremdsprachig sind.

## Einen fraglichen Dialog einzeln prüfen

Wenn du einen Sprachwechsel erwartest und der Entwurf leer bleibt, kannst du die Erkennung gezielt prüfen.

1. Öffne **Ausschnitt testen…** und wähle den Film. Beginne einige Sekunden vor dem Dialog. Für eine Szene bei Minute 12 und Sekunde 30 kannst du unter **Start (Sek.)** etwa `745` und unter **Länge (Sek.)** etwa `20` eingeben. Möglich sind 1 bis 600 Sekunden.
2. Lasse **Sprache** zunächst auf `auto`. Bei nur einer Tonspur genügt der **Tonspurindex** `-1`. Bei mehreren Spuren verwende den absoluten Streamindex aus der Liste im Hinweis.
3. Klicke **Transkription starten** und anschließend **Laufordner öffnen**. In `raw.srt` beginnen die Zeitmarken am Ausschnitt, in `film-time.srt` beziehen sie sich auf den ganzen Film. Vergleiche den Wortlaut mit dem gehörten Dialog.

Der Ausschnitttest erstellt ein Rohtranskript. Die Übersetzung und die Freigabe erfolgen über den Bibliotheksdialog. Schließe das Ausschnittfenster, um dorthin zurückzukehren.

## Den nächsten Schritt aus dem Status ablesen

| Situation | Was du tun kannst |
| --- | --- |
| Zur Prüfung | Öffne **Nächsten Entwurf prüfen**. Auch Filme mit ausschließlich unklaren Stellen oder Musikhinweisen können hier erscheinen. |
| Keine Vorschläge | Prüfe bekannte Sprachwechsel unter **Alle erkannten Zeilen**. Höre die Szene bei fehlendem Wortlaut im Film gegen. |
| Vorhandene deutsche Spur | Prüfe im Player, ob die bestehende Datei den richtigen Dialog enthält. Ein vorhandener Dateiname bestätigt keine inhaltliche Qualität. |
| Probleme oder Hinweise | Lies den Hinweis beim Film und im Verlauf. Prüfe Tonspur, Lesbarkeit und freien Speicher. Bei identischen Basisnamen im selben Ordner brauchen die Filme eindeutige Ziele. |
| Übersprungen | Eine gemerkte Ausnahme ist aktiv. Über die Jellyfin-Auswahl kannst du sie aufheben. |
| Unterbrochen | Prüfe den letzten Lauf und die Ursache. Lasse die gespeicherten Abschnitte im Projektordner bestehen. |

## Entwurf prüfen und freigeben

1. Filtere die Filmliste nach **Bereit zur Prüfung**. Wähle einen Film und öffne **Film prüfen**. **Nur unklare Stellen** zeigt, wo Gegenhören besonders wichtig ist. **Nur Musik / Gesang** zeigt die vom Entwurf ausgeschlossenen Musikstellen. **Lesedauer prüfen** zeigt Vorschläge mit langen Zeilen oder zu wenig Zeit zum Lesen. Die Warnungen beziehen sich auf den erzeugten Entwurf. Prüfe eigene Änderungen vor der Freigabe erneut.
2. Vergleiche Original, deutschen Vorschlag und Filmzeit. Öffne mit **Film öffnen** die Szene im Player. Achte auf Eigennamen, Verneinungen, Sprecherwechsel und kurze Zurufe. Konflikte mit einer anderen Zeitmarke können in der Prüfliste stehen, obwohl sie im Entwurf fehlen.
3. Korrigiere unter **Untertitel bearbeiten** ausschließlich die gewünschten Dialoge. Nummeriere die SRT-Einträge fortlaufend, vermeide zeitliche Überschneidungen und nutze ein bis zwei sichtbare Textzeilen je Eintrag. **Entwurf speichern** sichert die Arbeitsfassung. Über **Ergebnisordner** findest du auch das Transkript und die Prüfliste.
4. Wähle **Noch zu prüfen**. Vergleiche jeden Eintrag mit dem Ton und der aktuellen Fassung im Editor. Bestätige mit **Strg+Enter** die geprüfte Fassung oder die bewusste Auslassung. Geänderte Texte und Zeiten öffnen die betreffende Prüfung erneut. Bei einer verschobenen Startzeit prüfst du die Auslassung am alten Zeitpunkt und den neuen Block. Beim Filmwechsel oder Neuladen bleiben gespeicherte Texte erhalten, die Einzelentscheidungen werden zurückgesetzt.
5. Warte, bis die laufende Analyse beendet oder angehalten ist. Prüfe den Filmtitel erneut und bestätige **Für Jellyfin freigeben…**. Eine leere Fassung lässt sich nicht veröffentlichen.
6. Aktualisiere die Jellyfin-Bibliothek und prüfe im Zielplayer, ob `Film.de.forced.srt` zur richtigen Zeit erscheint. Eine automatische Auswahl hängt von den Spracheinstellungen und dem Client ab.

### Freigabe über die Kommandozeile

Der Monitor speichert die redaktionelle Freigabe in `Redaktion.json`. Erst danach kann `node subtitle-queue.mjs publish "<Ergebnisordner>"` dieselbe Fassung zum Beispiel nach einem abgebrochenen Schreibversuch erneut übertragen. Auch mit `--replace` bleibt die Einzelprüfung erforderlich. Verwende diese Option nur für den gewollten Austausch einer seit der Analyse unveränderten Spur.

Der Prüfvermerk hat das Format `version: 1`. Das Array `reviewedIds` enthält genau einmal jede positive ganzzahlige ID mit Status `foreign`, `unclear` oder `overlap`. Bei alten Zeilen ohne ID gilt die Position in der vollständigen Prüfliste, beginnend bei 1. `music` und `german` zählen nicht mit. Die folgenden Felder enthalten jeweils den SHA-256-Wert der unveränderten Dateibytes als Hexadezimaltext.

| Feld | Datei |
| --- | --- |
| `filmSha256` | `film.json` mit Quelldaten und Tonspurauswahl |
| `reviewSha256` | `review.json` mit Originaltext, Zeitmarken und Vorschlägen |
| `editedSha256` | `Bearbeitet.de.forced.srt` |
| `approvedSha256` | `Freigabe.de.forced.srt` |

Die beiden SRT-Dateien müssen bytegleich sein. Jede Änderung braucht eine neue Prüfung im Monitor. Das gilt auch für geänderte Zeilenumbrüche. Das Programm kontrolliert die Dateien vor und nach der technischen Untertitelprüfung. Nach erfolgreichem Schreiben vermerkt `Freigabe.json` den Hash des Prüfvermerks als `receiptSha256`. Diese Zuordnung erkennt nachträgliche Änderungen. Sie kann weder das tatsächliche Gegenhören noch die inhaltliche Richtigkeit beweisen.

Auch manuelle Ergänzungen und geänderte Zeitmarken müssen geprüft sein. Das Array `finalBlockHashes` enthält für jeden nichtleeren SRT-Block den SHA-256-Wert seiner UTF-8-Bytes in Dateireihenfolge. Als Trennzeichen gilt eine Leerzeile (`/\r?\n[ \t]*\r?\n/`). Der übrige Text bleibt unverändert, einschließlich eines einzelnen abschließenden Zeilenumbruchs.

Liegt dieselbe Spur bereits beim Film und fehlt der dazugehörige Veröffentlichungsnachweis, prüft ein erneuter Freigabeversuch den Inhalt und erfasst `confirmedExisting: true` in `Freigabe.json`. Die Filmspur bleibt dabei unverändert. Das Programm trifft keine Aussage darüber, wer die Datei vorher geschrieben oder ersetzt hat.

### Lesbarkeit kontrollieren

Ab 43 Zeichen sucht der automatische Entwurf nach einem passenden Zeilenumbruch zwischen Wörtern und bevorzugt Satzzeichen. Wenn eine Zeile über 42 Zeichen bleibt oder mehr als 20 Zeichen pro Sekunde zu lesen wären, erscheint ein Kürzungshinweis. Prüfe, wie lange der Text im Bild steht. Der Hinweis allein entfernt den Vorschlag nicht aus dem Entwurf.

### Schneller durch lange Prüflisten

| Bedienung | Wirkung |
| --- | --- |
| **Strg+F** | Aktiviert die Titelsuche. Die Suche ignoriert Groß- und Kleinschreibung und berücksichtigt den gewählten Statusfilter. |
| **Esc** im Suchfeld | Entfernt die Sucheingabe. |
| Doppelklick auf einen Vorschlag | Springt zur passenden Zeitmarke im Editor. Fehlt der Eintrag, erscheint ein Hinweis für den manuellen Abgleich. |
| **Strg+S** | Speichert die Arbeitsfassung, ohne sie für Jellyfin freizugeben. |

Der Monitor speichert Änderungen auch beim Wechsel des Films oder des Filmfilters. Die Arbeitsfassung liegt im Ergebnisordner als `Bearbeitet.de.forced.srt`. Der automatisch erzeugte Entwurf bleibt zum Vergleich erhalten.

### Wenn der Entwurf außerhalb des Monitors geändert wurde

Bei einem Konflikt unterbricht der Monitor das Speichern oder die Freigabe. Kopiere zunächst deine ungespeicherten Korrekturen. Wähle **Entwurf neu laden** und bestätige das Verwerfen erst, wenn du deine Änderungen gesichert hast. Der Monitor öffnet die gespeicherte Arbeitsfassung oder, falls sie fehlt, den ursprünglichen Entwurf. Vergleiche beide Fassungen und übernimm die noch fehlenden Korrekturen.

## Fortschritt über mehrere Filme

Die **Laufwerksübersicht** fasst dokumentierte Filme zusammen. **Statistik exportieren…** bietet die Übersicht oder das Filmprotokoll als CSV an. Die Statistik kann frühere Aufträge enthalten. Nutze für den aktuellen Auftrag die Filmliste. Behandle CSV-Dateien und Verlaufsdaten wie private Bibliotheksdaten.
