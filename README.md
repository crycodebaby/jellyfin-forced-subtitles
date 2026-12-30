# Jellyfin Forced Subtitles

**Deutsche Untertitel für fremdsprachige Dialoge in deutsch synchronisierten Filmen.**

Ein Film läuft auf Deutsch. Für ein kurzes Gespräch wechseln zwei Figuren ins Französische. Jellyfin Forced Subtitles sucht solche Stellen, übersetzt den Dialog lokal und zeigt dir Original, Zeitmarken und deutschen Entwurf zum Vergleich. Nach deiner Freigabe steht neben `Film.mkv` die Datei `Film.de.forced.srt`. Das Video bleibt unverändert.

**[Windows-Projekt als ZIP herunterladen](https://github.com/crycodebaby/jellyfin-forced-subtitles/archive/refs/heads/main.zip)** · [Einrichtung](#einrichtung) · [Erster Film](#erster-film) · [Bedienung](WORKFLOW.md) · [Neu in der Beta](CHANGELOG.md) · [Fehlersuche](#fehlersuche)

> **Beta · Windows x64 · Vulkan · Deutsche Oberfläche**
> Die Anwendung läuft eigenständig auf deinem PC. Du brauchst weder ein Jellyfin-Plugin noch einen API-Schlüssel. Die ZIP enthält den Quellcode. Die Modelle werden bei der Einrichtung separat geladen.

![Whisper Studio mit Filmfortschritt, Warteschlange und Fehlermeldung](docs/studio.gif)

*Beispieldaten, zeitlich gerafft.* Links siehst du die Phase des aktuellen Films, rechts die gesamte Warteschlange. **Zum Film** springt zur aktiven Zeile. **Fehler öffnen** zeigt den betroffenen Titel.

Nach fünf Minuten ohne neue Statusmeldung wechselt die Anzeige in einen Wartezustand. Das allein bedeutet noch keinen Absturz. Der Monitor hält die Verarbeitung dabei nicht an. Für eine ruhige Darstellung setze vor dem Start in PowerShell `$env:JFS_REDUCED_MOTION = 1`.

## Vom Dialog zur Untertitelspur

Die **Automatik** durchsucht einen lokalen Filmordner mit Unterordnern. Über die **Jellyfin-Auswahl** kannst du einzelne Titel vorbereiten. Für einen kurzen Probelauf gibt es **Ausschnitt testen**. Dieser Modus testet die Transkription ohne Übersetzung.

| Schritt | Was passiert |
| --- | --- |
| Finden | Wähle einen lokalen Ordner oder einzelne Jellyfin-Filme. Die Analyse bevorzugt die deutsche Haupttonspur. |
| Transkribieren | Whisper verarbeitet überlappende Abschnitte. Fertige Abschnitte bleiben beim Anhalten erhalten. |
| Übersetzen | Ein lokales Sprachmodell erstellt deutsche Vorschläge. Dasselbe Modell prüft sie in einer zweiten Anfrage. Unsichere Zeilen bleiben in der Prüfliste sichtbar. |
| Prüfen | Vergleiche Wortlaut und Übersetzung, höre die Szene gegen und bearbeite den SRT-Entwurf. |
| Freigeben | Erst nach der Einzelprüfung und deiner abschließenden Bestätigung prüft das Programm die SRT mit FFmpeg und schreibt sie neben den Film. |

Sprachwechsel innerhalb eines Satzes, Musik und leise Stimmen können zu Lücken oder erfundenen Zeilen führen. Eingeblendete Schilder ohne Ton erkennt das Werkzeug nicht. Prüfe deshalb auch Szenen, für die kein Vorschlag vorliegt.

## Einrichtung

### Voraussetzungen

| Komponente | Was du brauchst |
| --- | --- |
| PC | Windows x64, Vulkan-fähige GPU mit aktuellem Treiber und Platz für Modelle und Arbeitsdateien. Allein das vorgeschlagene Übersetzungsmodell benötigt rund 10 GB auf dem Datenträger. |
| Laufzeit | [PowerShell 7.2 oder neuer](https://github.com/PowerShell/PowerShell/releases) und [Node.js 24 mit npm](https://nodejs.org/). Öffne nach der Installation ein neues Terminal. |
| Filmton | `ffmpeg.exe` und `ffprobe.exe`, etwa aus [Jellyfin Server](https://jellyfin.org/downloads/server/). Bei einem anderen Speicherort setze `JFS_FFMPEG_DIR` wie in der [Fehlersuche](#fehlersuche) beschrieben. |
| Übersetzung | [Ollama für Windows](https://ollama.com/download/windows) oder ein [lokaler llama.cpp-Server](#alternative-für-einen-vorhandenen-llamacpp-server). |

### Schnellstart mit Ollama

Entpacke die ZIP vollständig in einen beschreibbaren Ordner. Öffne **PowerShell 7** in dem Ordner, der `Setup.ps1` enthält. Starte Ollama und führe diese Befehle nacheinander aus.

```powershell
./Setup.ps1
ollama pull qwen3.5:9b-q8_0
node doctor.mjs
./Whisper-Monitor.cmd
```

Danach genügt ein Doppelklick auf **Whisper-Monitor.cmd**. Für Musik und Gesang empfehlen wir zusätzlich die [lokale Audioanalyse](docs/MUSIC.md). Richte sie vor der ersten größeren Warteschlange ein. Ohne das Zusatzmodul werden Musikhinweise nur im erkannten Text gesucht.

```powershell
npm.cmd ci --prefix tools/music --ignore-scripts --no-audit --no-fund
node tools/music/install.mjs
node tools/music/install.mjs --verify
```

Die Automatik prüft die Werkzeuge nach der Ordnersuche, bevor sie den ersten Auftrag startet. Ist Ollama ausgeschaltet, kann der erste Analyseauftrag es bei abgewiesener Verbindung lokal starten. Bei einer fehlerhaften Antwort eines laufenden Dienstes bleibt die Analyse angehalten. Prüfe dann den Dienst und wiederhole die Startprüfung.

### Was das Setup lädt

Das Skript prüft neue Downloads per SHA-256, entpackt [whisper.cpp mit Vulkan](https://github.com/SubtitleEdit/support-files/releases/tag/whispercpp-197) und installiert [Large V3 Turbo Q5_0](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3-turbo-q5_0.bin) sowie die [JFK-Sprachprobe](https://github.com/ggml-org/whisper.cpp/blob/master/samples/jfk.wav) im Projektordner. Bereits vorhandene Programmordner bleiben erhalten.

Für eine Offline-Installation übergib `./Setup.ps1 -OfflineFolder .\downloads` mit der x64-Vulkan-ZIP als `whisper-vulkan-x64.zip`, `ggml-large-v3-turbo-q5_0.bin` und `jfk.wav`. Der gewählte lokale Übersetzungsdienst und sein Modell müssen separat bereitstehen.

### Kurzer Funktionstest

```powershell
./Setup.ps1 -VerifyOnly
node doctor.mjs
ollama list
./run-whisper.ps1 -InputFile ./samples/jfk.wav -Language en -DurationSeconds 11
```

`-VerifyOnly` vergleicht Whisper, Sprachprobe und Modell mit den erwarteten SHA-256-Prüfsummen, ohne Dateien herunterzuladen. Die Startprüfung kontrolliert die Werkzeuge, die Prüfsumme des Whisper-Modells und die Modellliste des gewählten lokalen Übersetzungsdienstes. Sie startet keinen Server und liest keine Filmordner. Wenn du nur die Installation ohne laufenden Übersetzungsdienst prüfen willst, verwende `node doctor.mjs --tools-only`. Der letzte Aufruf erzeugt unter `runs/` eine englische `raw.srt`. Er testet die Spracherkennung ohne Übersetzung.

### Alternative für einen vorhandenen llama.cpp-Server

Wenn du bereits einen lokalen llama.cpp-Server mit strukturierter JSON-Ausgabe betreibst, kannst du ihn anstelle von Ollama nutzen. Starte den Server selbst und übernimm den exakten Modellnamen aus der Abfrage. Ersetze den Beispielport durch deinen tatsächlich verwendeten Port. Die Einstellungen gelten für das aktuelle PowerShell-Fenster und die daraus gestarteten Prozesse.

```powershell
$env:JFS_LLAMA_PORT = '8080'
(Invoke-RestMethod "http://127.0.0.1:$env:JFS_LLAMA_PORT/v1/models").data.id
$env:JFS_TRANSLATION_MODEL = '<exakte Modell-ID aus der Liste>'
./Whisper-Monitor.cmd
```

In diesem Modus entfallen Ollama-Installation, `ollama pull` und `ollama list`. Whisper bleibt für die Spracherkennung zuständig. Für einen Vergleich verschiedener Übersetzungsmodelle nutze getrennte Arbeitskopien mit eigenen Ergebnisordnern.

## Erster Film

1. Öffne **Whisper-Monitor.cmd** und wähle in der **Automatik** mit **Ordner wählen** einen kleinen Filmordner. **Filme zählen** zeigt, welche Filme einschließlich Unterordnern erfasst werden.
2. Prüfe den Umfang und klicke **Automatik starten**. Für einzelne Titel aus einer großen Bibliothek nutze stattdessen die [Jellyfin-Auswahl](WORKFLOW.md#einzelne-titel-aus-jellyfin).
3. Öffne **Nächsten Entwurf prüfen** und filtere nach **Noch zu prüfen**. Vergleiche Namen, Aussage und Zeitmarken mit der Szene. Bearbeite den Entwurf bei Bedarf und bestätige jede relevante Stelle mit **Strg+Enter**. Auch bewusst ausgelassene Zeilen müssen geprüft werden. Änderungen an Text oder Zeit öffnen die betroffene Prüfung erneut.
4. Bestätige **Für Jellyfin freigeben**. Aus `Film.mkv` und der geprüften Fassung entsteht das Dateipaar `Film.mkv` und `Film.de.forced.srt`. Die Videodatei bleibt unverändert.
5. Aktualisiere die Filmbibliothek in Jellyfin und prüfe die Spur im Player. Automatische Auswahl hängt von Client und Benutzerprofil ab.

Die Automatik überspringt vorhandene, nicht leere `*.de.forced.srt` zum selben Film. Andere Dateinamen und eingebettete Spuren werden dabei nicht als gleichwertig erkannt. Leere Dateien und zwei Filme mit demselben Zieldateinamen erfordern eine Prüfung.

## Aktualisieren

Halte einen laufenden Auftrag an und warte auf die Bestätigung. Entpacke die neue Version in einen eigenen Ordner. Bewahre die alte Version samt `runs/` und eigenen Bearbeitungen auf. Eine neue Projektkopie hat ihren eigenen Arbeitsstand. Ältere Prüfentscheidungen werden nicht automatisch übernommen. Teste zuerst einen Film.

## Fehlersuche

| Symptom | Abhilfe |
| --- | --- |
| Kein Jellyfin-Laufwerk | Wähle den Ordner direkt in der Automatik. Für die Jellyfin-Auswahl kannst du alternativ `JFS_MOVIES` setzen. Ohne diese Variable liest die Auswahl `movies.collection` und `.mblink` unter `%ProgramData%\Jellyfin\Server\root\default`. |
| FFmpeg fehlt | Standard ist `%ProgramFiles%\Jellyfin\Server`. Bei einem anderen Speicherort setze zum Beispiel `$env:JFS_FFMPEG_DIR = 'C:\FFmpeg\bin'` und starte `./Whisper-Monitor.cmd` im selben Fenster. Der Ordner muss `ffmpeg.exe` und `ffprobe.exe` enthalten. |
| Modell fehlt | Prüfe bei Ollama die Ausgabe von `ollama list`, bei llama.cpp die Modell-ID aus `/v1/models`. Verwende für `JFS_TRANSLATION_MODEL` nur ein lokal installiertes Modell mit strukturierter JSON-Ausgabe. |
| Vulkan fehlt | Prüfe Grafiktreiber und `ggml-vulkan.dll`. Für die einzelne Sprachprobe ist `-Cpu` möglich. |
| Prüfsumme falsch | Verwirf den abweichenden Download und prüfe die Quelle. Das Setup akzeptiert nur die festgelegten Versionen. |

Beispiel für die Jellyfin-Auswahl mit einem einzelnen Filmordner. Starte den Monitor im selben Terminal, damit er die Einstellung übernimmt.

```powershell
$env:JFS_MOVIES = 'D:\Filme'
./Whisper-Monitor.cmd
```

## Lokale Daten

Audioabschnitte, Filmpfade, Protokolle, Entwürfe und Prüfstände unter `runs/` können private Inhalte enthalten. Bewahre diesen Ordner lokal auf. Löschen entfernt auch den gespeicherten Fortschritt. Die Anwendung spricht standardmäßig Ollama unter `127.0.0.1:11434` an, alternativ llama.cpp unter dem eingestellten lokalen Port. Nutze für private Inhalte ausschließlich ein lokal ausgeführtes Modell. Für die Einrichtung ist Internet erforderlich, sofern die Pakete noch fehlen.

## Testergebnisse und Mitarbeit

Die [Tests mit Filmton](docs/SCENE-RESULTS.md#bedeutungsprüfung-und-sprachwahl-am-21-dezember-2026) dokumentieren auch verbleibende Bedeutungsfehler und Lesewarnungen. Es gibt noch keinen vollständigen Abnahmetest für eine Bibliothek mit über 1.000 echten Filmen.

Für einen [Fehlerbericht](https://github.com/crycodebaby/jellyfin-forced-subtitles/issues) helfen Windows-Version, GPU, der letzte erfolgreiche Schritt und eine anonymisierte Fehlermeldung. Beschreibe, was du erwartet hast und was passiert ist. Entferne Filmtitel, private Pfade und komplette Transkripte.

## Entwicklung

Die Projektkopie verarbeitet standardmäßig bis zu 16 Audioabschnitte je Whisper-Aufruf. In zwei [Vergleichen mit echtem Filmton](docs/SCENE-RESULTS.md#englische-tonspur-und-wahl-der-gruppengröße) blieb die Ausgabe bei kürzerer Laufzeit gleich. Wenn du auf deinem Rechner kleinere Gruppen ausprobieren möchtest, setze vor dem Start im selben PowerShell-Fenster beispielsweise `$env:JFS_BATCH_SIZE = '8'`. Deine Filmauswahl bleibt dabei erhalten.

`node --test "tests/*.test.mjs"` startet die lokale Testsuite. Der [Testplan](docs/TESTING.md) trennt synthetische Fälle, Vulkan-Integration und [echte Filmübersetzung mit Referenzfenstern](docs/TESTING.md#referenzfenster-auswerten). Der [Einstieg für Agenten](AGENTS.md) führt zu [Architektur](docs/ARCHITECTURE.md) und [Übergabe](docs/HANDOFF.md). Bitte veröffentliche keine unbearbeiteten Protokolle oder Bildschirmfotos deiner Bibliothek.

Das Projekt entstand für die [Smairys Mediathek für Samsung Tizen](https://github.com/crycodebaby/jellyfin-client-tizen-legacy) und läuft eigenständig. Unabhängiges Community-Projekt. Der Quellcode steht unter der [MIT-Lizenz](LICENSE). Externe Programme und Modelle unterliegen ihren eigenen Lizenzen.
