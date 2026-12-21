# Jellyfin Forced Subtitles

**Deutsche Untertitel für die kurzen Szenen, in denen eine synchronisierte Tonspur die Sprache wechselt.**

Ein Film läuft auf Deutsch. Zwei Figuren wechseln für 20 Sekunden ins Französische. Mit diesem Windows-Werkzeug kannst du genau für diesen Dialog deutsche Untertitel vorbereiten und als `Film.de.forced.srt` neben dem Video speichern.

[Einrichtung](#einrichtung) · [Erster Film](#erster-film) · [Ablauf und Bedienung](WORKFLOW.md) · [Fehlersuche](#fehlersuche)

> **Beta · Windows x64 · Vulkan · Deutsche Oberfläche**
> Standalone desktop companion for Jellyfin. Transcribe movie audio with whisper.cpp, translate selected lines into German with local Ollama and review the result before publishing. No Jellyfin plugin or API key required.

## Vom Dialog zur Untertitelspur

| Schritt | Was passiert |
| --- | --- |
| Finden | Der Monitor liest lokale Filmordner und bevorzugt die deutsche Haupttonspur. |
| Transkribieren | Whisper verarbeitet überlappende Abschnitte. Fertige Abschnitte bleiben beim Anhalten erhalten. |
| Übersetzen | Ollama bewertet die erkannten Zeilen und schlägt deutsche Texte vor. Unklare Stellen landen auf der Prüfliste. |
| Prüfen | Vergleiche Wortlaut und Übersetzung, höre die Szene gegen und bearbeite den SRT-Entwurf. |
| Freigeben | Erst nach Bestätigung prüft das Programm Zeitmarken und Lesbarkeit und schreibt die separate SRT-Datei. |

Sprachwechsel innerhalb eines Satzes, Musik und leise Stimmen können zu Lücken oder erfundenen Zeilen führen. Eingeblendete Schilder ohne Ton erkennt das Werkzeug nicht. Prüfe deshalb auch Szenen, für die kein Vorschlag vorliegt.

## Einrichtung

1. Installiere [PowerShell 7.2 oder neuer](https://github.com/PowerShell/PowerShell/releases), [Node.js 24](https://nodejs.org/), [Ollama für Windows](https://ollama.com/download/windows) und [Jellyfin Server](https://jellyfin.org/downloads/server/). Die Warteschlange benötigt eine Vulkan-fähige GPU mit passendem Treiber.
2. [Quellcode herunterladen](https://github.com/crycodebaby/jellyfin-forced-subtitles/archive/refs/heads/main.zip) und in einen beschreibbaren Ordner entpacken. Öffne dort PowerShell 7. Alternativ kannst du das Repository klonen.
3. Lade die lokalen Komponenten. Das Sprachmodell benötigt mehrere GB Speicherplatz.

```powershell
./Setup.ps1
ollama pull qwen3.5:9b-q8_0
```

Das Skript prüft neue Downloads per SHA-256, entpackt [whisper.cpp mit Vulkan](https://github.com/SubtitleEdit/support-files/releases/tag/whispercpp-197) und installiert [Large V3 Turbo Q5_0](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-large-v3-turbo-q5_0.bin) sowie die [JFK-Sprachprobe](https://github.com/ggml-org/whisper.cpp/blob/master/samples/jfk.wav) im Projektordner. Bereits vorhandene Programmordner bleiben erhalten. Für eine Offline-Installation übergib `./Setup.ps1 -OfflineFolder .\downloads` mit der x64-Vulkan-ZIP als `whisper-vulkan-x64.zip`, `ggml-large-v3-turbo-q5_0.bin` und `jfk.wav`. Ollama und sein Modell werden separat benötigt.

### Kurzer Funktionstest

```powershell
./run-whisper.ps1 -InputFile ./samples/jfk.wav -Language en -DurationSeconds 11
node subtitle-queue.mjs drives
```

Der erste Aufruf erzeugt unter `runs/` eine englische `raw.srt` mit der Sprachprobe. Der zweite zeigt die erkannten Filmordner. Beide Schritte funktionieren ohne Filmverarbeitung.

## Erster Film

1. Starte **Whisper-Monitor.cmd**. Wähle ein Laufwerk und zuerst **Einzelne Filme auswählen**. Ohne Auswahl kann das gesamte Laufwerk innerhalb der erkannten Bibliotheken verarbeitet werden.
2. Starte die Vorbereitung. **Anhalten** sichert den Fortschritt. Ein laufender Übersetzungsblock kann noch Zeit benötigen.
3. Öffne einen Entwurf. Prüfe Namen, Sprache und Zeitmarken. Verwende pro Eintrag höchstens zwei Textzeilen.
4. Bestätige **Für Jellyfin freigeben**. Aus `Film.mkv` und der geprüften Fassung entsteht das Dateipaar `Film.mkv` und `Film.de.forced.srt`. Die Videodatei bleibt unverändert.
5. Aktualisiere die Filmbibliothek in Jellyfin und prüfe die Spur im Player. Automatische Auswahl hängt von Client und Benutzerprofil ab.

Eine vorhandene gleichnamige SRT wird bei der üblichen Laufwerksanalyse übersprungen. Andere Dateinamen und eingebettete Spuren werden dabei nicht als gleichwertig erkannt. Zwei Videos mit gleichem Basisnamen im selben Ordner teilen sich einen SRT-Zielpfad.

## Fehlersuche

| Symptom | Abhilfe |
| --- | --- |
| Kein Laufwerk | Setze `JFS_MOVIES` auf einen lokalen Filmordner mit Laufwerksbuchstaben. Die automatische Suche liest Jellyfins `movies.collection` und `.mblink` unter `%ProgramData%\Jellyfin\Server\root\default`. |
| FFmpeg fehlt | Setze `JFS_FFMPEG_DIR` auf den Ordner mit `ffmpeg.exe` und `ffprobe.exe`. Standard ist `%ProgramFiles%\Jellyfin\Server`. |
| Modell fehlt | Vergleiche `ollama list` mit dem Modellnamen. Verwende für `JFS_TRANSLATION_MODEL` nur ein lokal installiertes Modell mit strukturierter JSON-Ausgabe. |
| Vulkan fehlt | Prüfe Grafiktreiber und `ggml-vulkan.dll`. Für die einzelne Sprachprobe ist `-Cpu` möglich. |
| Prüfsumme falsch | Verwirf den abweichenden Download und prüfe die Quelle. Das Setup akzeptiert nur die festgelegten Versionen. |

Beispiel für einen einzelnen Filmordner. Starte den Monitor im selben Terminal, damit er die Einstellung übernimmt.

```powershell
$env:JFS_MOVIES = 'D:\Filme'
./Whisper-Monitor.cmd
```

## Lokale Daten

Audioabschnitte, Filmpfade, Protokolle, Entwürfe und Prüfstände unter `runs/` können private Inhalte enthalten. Bewahre diesen Ordner lokal auf. Löschen entfernt auch den gespeicherten Fortschritt. Die Anwendung spricht Ollama unter `127.0.0.1:11434` an. Nutze ein lokales Modell und keinen Cloud-Dienst. Für die Einrichtung ist Internet erforderlich, sofern die Pakete noch fehlen.

## Entwicklung

`node --test tests/queue.test.mjs` prüft mit synthetischen Dateien die Ordnersuche, den Monitor, das Anhalten und die Freigabe. Der positive FFmpeg-Test entfällt, wenn FFmpeg fehlt. Tests benötigen weder echte Filme noch Modell-Downloads. Bitte veröffentliche keine unbearbeiteten Protokolle oder Bildschirmfotos deiner Bibliothek.

Das Projekt entstand für die [Smairys Mediathek für Samsung Tizen](https://github.com/crycodebaby/jellyfin-client-tizen-legacy) und läuft eigenständig. Unabhängiges Community-Projekt. Der Quellcode steht unter der [MIT-Lizenz](LICENSE). Externe Programme und Modelle unterliegen ihren eigenen Lizenzen.
