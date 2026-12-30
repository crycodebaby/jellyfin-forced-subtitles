# Architektur und Zustandsdaten

[Einstieg](../AGENTS.md) · [Testplan](TESTING.md) · [Übergabe](HANDOFF.md)

## Vom Auftrag zum Ergebnis

`Whisper-Monitor.cmd` startet PowerShell 7. `whisper-monitor.ps1` stellt den Ausschnitttest bereit. `whisper-library.ps1` steuert den Bibliotheksdialog, startet Node-Prozesse und zeigt deren Status an. Die Oberflächenlogik speichert redaktionelle Änderungen getrennt vom generierten Entwurf.

| Auftrag | Einstieg | Zuständigkeit |
| --- | --- | --- |
| Ordner zählen | `node auto.mjs run "<Ordner>" --dry-run` | Vorschau als JSON, ohne Analyse oder Ersetzen des letzten Automatikstatus |
| Automatik | `node auto.mjs run "<Ordner>"` | Ordner prüfen, Filme suchen, Kollisionen erkennen, Werkzeuge prüfen und Filmgruppen abarbeiten |
| Status und Pause | `node auto.mjs status`, `node auto.mjs stop <runId>` | Status lesen oder gezielt die zurückgegebene Lauf-ID anhalten. Nur in der eigenen Instanz aufrufen. |
| Jellyfin-Auswahl | `subtitle-queue.mjs` mit `drives`, `inventory`, `drive` oder `analyze` | Lokale Bibliotheken entdecken und gezielte Aufträge ausführen |
| Freigabe | `publish` in `subtitle-queue.mjs` | Geprüfte Fassung validieren und separat neben dem Video ablegen |

Die Automatik verwendet eine eigene Sperre. Die Warteschlange serialisiert Analyse und Freigabe. Ein Stoppsignal ist eine Anforderung. Erst wenn der zuständige Prozess beendet ist, lässt sich eine Pause sicher von laufender Arbeit unterscheiden. Nach einem Absturz Sperren und Status gemeinsam prüfen. Keine Dateien auf Verdacht löschen.

### Startprüfung und lokale Übersetzung

`node doctor.mjs` liest weder Bibliotheken noch Warteschlangen. Es prüft die Windows-Werkzeuge und die Modellprüfsumme und fragt die Modellliste von Ollama oder llama.cpp über die Loopback-Adresse ab. Weiterleitungen, Cloud-Modellnamen und als entfernt gekennzeichnete Modelle sind ausgeschlossen. Die Modellliste allein beweist nicht, wo ein selbst konfigurierter Server Anfragen verarbeitet.

Die Automatik legt zunächst ihren Status an und sucht Filmdateien. Bei offenen Aufträgen prüft sie vor der ersten Gruppe die Werkzeuge und das Modell einmal über `--tools-only`. Direkte Aufträge über `analyze` und `drive` prüfen das Whisper-Modell nach der Stoppkontrolle selbst. Jeder Worker kontrolliert vor dem ersten Film die Modellliste. Nur bei einer abgelehnten Verbindung zu Ollama darf er den lokalen Dienst selbst starten. Zeitüberschreitungen, ungültige Antworten und fehlende Modelle führen zum Abbruch. llama.cpp muss bereits laufen.

### Status richtig auswerten

Der Worker bündelt Prozentmeldungen pro Sekunde. Phasenwechsel werden sofort versucht. Bei einer Windows-Dateisperre hält er nur den neuesten Stand im Speicher und versucht die Anzeige mit wachsendem Abstand erneut. Ein gesperrtes Verlaufsprotokoll erzeugt eine Warnung. Auch der Koordinator darf eine gesperrte Zwischenanzeige nachholen. Beim Abschluss müssen beide Prozesse ihren Endstand schreiben. Ein dauerhafter Fehler darf keinen erfolgreichen Abschluss vortäuschen.

Für erforderliche Dateien schreibt der Worker zunächst eine eigene temporäre Datei mit Flush. Bei EPERM, EBUSY oder EACCES wiederholt er das Umbenennen bis zu neunmal mit insgesamt 2,13 Sekunden geplanter Wartezeit. Die bestehende Datei bleibt bis zum erfolgreichen Austausch erhalten. Erst nach Prüfung der Prüfsummen aller erwarteten Ergebnisdateien gilt die Analyse als abgeschlossen.

Die Analyse wiederholt einen Film bei ausgewählten technischen Fehlern höchstens zweimal nach einer und drei Sekunden. Jede Wiederholung prüft Stopp, Ausschluss, Film und gespeicherte Abschnitte erneut. Ungültige Eingaben, voller Datenträger und fachliche Unsicherheit lösen keine Wiederholung aus. Der Freigabeschritt wird nie automatisch wiederholt.

Nach einem regulär angehaltenen oder abgeschlossenen Lauf zieht `node auto.mjs run "<Ordner>" --retry-failed-first` die offenen Fehler desselben Ordners vor. Der erneute Scan prüft alle Dateien und übernimmt intakte Ergebnisse. Anschließend läuft der übrige Auftrag weiter. Ohne Schalter bleiben frühere Fehler hinten. Eine laufende Instanz zuerst über ihre eigene Lauf-ID anhalten und den Abschluss abwarten.

Für den letzten Abschnitt zählt das Ende der gewählten Tonspur relativ zum Containerstart. Bei fehlenden Zeitangaben gilt die Filmdauer. Ein vor dem Bild endender Ton erfordert keinen weiteren leeren Abschnitt. Leere Daten mitten im Film bleiben ein Fehler.

Die Übersetzung und die Bedeutungsprüfung zerlegen fehlerhafte Modellantworten bis zur einzelnen Zeile. Technische Ausfälle werden weitergereicht. Bei Filmen über 20 Sekunden wird für verbleibende Vorschläge der Wortlaut in kurzen, separat decodierten Fenstern gegengeprüft. `speechConfirmed` kennzeichnet die Übereinstimmung mit diesem zweiten Whisper-Durchlauf. Beide Durchläufe können denselben Fehler machen. Musikübergänge, Wiederholungen und zweifelhafte Stellen bleiben zur Prüfung erhalten. Kurze Einblendungen erhalten möglichst eine Sekunde Lesezeit, ohne die nächste Einblendung oder das Filmende zu überschreiten. Die erkannten Sprachzeiten bleiben erhalten.

- `runId` bezeichnet einen konkreten Lauf, `ownerPid` dessen Prozess. Die Automatik prüft die Lauf-ID beim Kontakt mit dem Besitzer über eine lokale Named Pipe. So kann eine veraltete ID einen späteren Lauf nicht anhalten.
- `scannedFolders` und `scannedEntries` zählen die bisher besuchten Ordner und Einträge. Solange `scanComplete` falsch ist, kann sich die Filmzahl noch ändern.
- `total` setzt sich aus `completed`, `skipped`, `failed` und `pending` zusammen. `reviewCount` ist in `completed` enthalten. Ein fertiger Entwurf wartet weiterhin auf die menschliche Freigabe. `issueCount` erfasst Suchprobleme separat.
- `stopRequested` zeigt eine laufende Stoppanforderung. `stopped` und `running` erst nach dem Übergang in den Ruhezustand als abgeschlossene Pause interpretieren.

## Erkennung und Übersetzung

1. `inspect` ermittelt Laufzeit und Tonspur per FFprobe. Die automatische Auswahl bevorzugt deutsche Hauptspuren. Ohne passende Sprachmarkierung kann eine andere Hauptspur gewählt werden. `audioStreamIndex` in einem gezielten Auftrag bezeichnet den absoluten FFprobe-Streamindex.
2. `transcribeGroup` extrahiert mit FFmpeg 20 Sekunden lange Kernabschnitte mit bis zu zwei Sekunden Kontext pro Seite. Whisper verarbeitet die Abschnitte lokal. `reconcile` gleicht gleichlautende Zeilen aus verschiedenen Fenstern paarweise ab. Sie müssen mindestens die Hälfte der kürzeren Zeitspanne teilen. Die beste relative Überschneidung hat Vorrang. Ein abweichender Sprachhinweis bleibt als `otherLanguage` erhalten.
3. Die Warteschlange prüft das Übersetzungsmodell bei Ollama auf `127.0.0.1:11434`. Mit `JFS_LLAMA_PORT` nutzt `localApi` stattdessen den laufenden lokalen llama.cpp-Server über `/v1/models` und `/v1/chat/completions`. `validateRows` prüft die Antwortzuordnung. `assembleReview` behandelt widersprüchliche Sprachhinweise. `makeDraft` lässt Zeitkonflikte in der Prüfliste sichtbar.
4. `Test-FilmSubtitles.ps1` prüft die SRT-Struktur, Filmgrenzen, Überschneidungen und Lesbarkeit durch FFmpeg. Ob die Übersetzung zur Szene passt, entscheidet der Mensch.

### Unsichere Stellen nachvollziehen

- Beim Abgleich hat identischer Wortlaut nach Normalisierung Vorrang vor abweichenden Schreibweisen. Ein enger Sonderfall berücksichtigt ein zusätzliches Schluss-e bei einem langen Namen am Ende eines längeren Satzes. Er setzt eine starke zeitliche Übereinstimmung voraus und bewahrt die Alternative als `otherOriginal`. Zahlen, Verneinungen und sonstige Wortänderungen dürfen nicht durch eine allgemeine Ähnlichkeitssuche verloren gehen.
- `speechEnd` prüft bei langen Segmenten, ob das letzte Satzzeichen mehrere Sekunden nach dem letzten Wort beansprucht. Nur wenn die Wortzeiten plausibel sind und der Satzzeichenbereich den langen Nachlauf belegt, kürzt die Funktion ihn bis 350 Millisekunden hinter das letzte Wort.
- `assembleReview` stuft einen fremdsprachigen Vorschlag bei einer ermittelten Wortkonfidenz unter 0,5 als unklar ein. Auch eine unverändert kopierte Zeile oder ein Widerspruch zwischen `sourceLanguage` und der Klassifikation verlangt Gegenhören.
- Überdeckt eine abweichende deutsche Lesart aus einem anderen Erkennungsfenster mindestens 60 Prozent der Dauer eines fremdsprachigen Vorschlags, bleibt der fragliche Vorschlag zur Prüfung sichtbar.
- Bekannte Musik- oder Geräuschbezeichnungen gehen zur Prüfung. Dasselbe gilt für eine erkannte Passage über zwölf Sekunden mit weniger als 2,5 Zeichen pro Sekunde im bereinigten Original.
- Bei als deutsch eingestuften Zeilen führen nichtlateinische Buchstaben oder ein abweichender Sprachhinweis in einer bis zu vier Sekunden langen Äußerung zur Prüfung. Stelle bei Bedarf den Filter auf **Alle erkannten Zeilen**, um auch unauffällige Klassifizierungen zu kontrollieren.

### Fehler während der Übersetzung

Bei einer falsch formatierten Modellantwort teilt `recoverTranslations` den Block in kleinere Gruppen. Bleibt die Antwort für eine einzelne Zeile ungültig, erhält sie einen Prüfhinweis. Ein Verbindungsfehler bleibt ein technischer Fehler. `interruptibleTranslation` prüft während einer offenen Anfrage regelmäßig auf Stopp oder Überspringen. Nach einem Abbruch werden beim nächsten Lauf nur vollständig gespeicherte Übersetzungsblöcke übernommen.

### Verarbeitung begrenzen

Die Automatik übergibt bis zu acht **Filme** pro Auftrag. Nach acht aufeinanderfolgenden Filmfehlern bricht sie auch über Gruppengrenzen hinweg ab. Prüfe Werkzeuge und Laufwerk vor der Wiederaufnahme. `JFS_MIN_FREE_GB` bestimmt die Mindestreserve für die Analyse, standardmäßig 2 GB.

`JFS_BATCH_SIZE` steuert unabhängig davon die Anzahl **Audioabschnitte** je Whisper-Aufruf. Gültig sind ganze Zahlen von 1 bis 16, der Standard dieser Projektkopie ist 16. Ein größerer Wert erhöht die Menge der vorbereiteten Audiodaten. Vergleiche Änderungen mit demselben Material und denselben Modellversionen.

## Welche Datei beantwortet welche Frage?

Alle Pfade beziehen sich auf die jeweilige Projektkopie. Die Filmdaten unter `runs/queue/<ID>/` gehören zu einer konkreten Analyse.

| Frage | Datei | Bedeutung |
| --- | --- | --- |
| Welcher Lauf ist aktiv? | `runs/auto/status.json`, `runs/auto/auto.lock`, `runs/queue/queue.lock` | Gesamtstatus und Prozesszuordnung |
| Welche Titel wurden ausgewählt? | `runs/monitor/*.json.queue.json` | Gespeicherte Filmauswahl für den Wiederanlauf. Beim Verlust der Auswahl muss der Nutzer die Titel neu wählen. |
| Welche Gruppe läuft? | `runs/auto/batch.json`, `runs/auto/batch-status.json` | Auftrag und Status einer Teilmenge |
| Was weiß die Bibliothek? | `runs/queue/library-ledger.json`, `runs/queue/excluded/` | Letzter dokumentierter Filmstand und Ausnahmen. Ein Eintrag allein beweist keine vollständige Analyse. |
| Welches Medium wurde analysiert? | `film.json` | Dateimerkmale, Tonspur, Übersetzungsmodell, Backend und ursprünglicher Untertitelstand |
| Wo kann die Verarbeitung fortsetzen? | `clip-*.json`, `translation-*.json` | An Eingaben gebundene Zwischenstände |
| Was wurde erkannt? | `Transkript.txt`, `review.json`, `Pruefliste.tsv` | Wortlaut, Einstufung, Kandidaten und Hinweise |
| Ist die Analyse vollständig? | `completion.json` | Version und Prüfsummen der erwarteten Ergebnisse, einschließlich Entwurf, falls erzeugt |
| Welche Fassung gilt? | `Entwurf.de.forced.srt`, `Bearbeitet.de.forced.srt`, `Freigabe.de.forced.srt` | Maschineller Vorschlag, gespeicherte Korrektur, zur Freigabe übergebene Fassung |
| Was wurde geschrieben? | `Freigabe.json`, Zieldatei im Filmordner | Nach erfolgtem Schreiben Zielinhalt und Freigabevermerk abgleichen. Eine lokale Freigabefassung allein beweist keine Veröffentlichung. |

## Freigegebene Untertitel im lokalen Test

Der [Adapter](../tools/media-handoff.mjs) gehört zum isolierten Entwicklungszweig. Der laufende Monitor, die Ordnersuche und der bisherige Weg zum Schreiben einer SRT neben den Film bleiben unverändert. Kein automatischer Scan und keine Übergabe von Entwürfen. Die GPU bleibt auf Windows. Ein [Test mit künstlicher Freigabe](../tests/media-handoff.test.mjs) zeigt den Einstieg.

1. Einmalig mit `createOutbox(file)` im eigenen Testverzeichnis eine neue SQLite-Datei anlegen. `openOutbox(file)` öffnet nur eine vorhandene Versanddatenbank. Wenn sie fehlt oder beschädigt ist, die Ursache klären. Keine Ersatzdatei über die bisherige schreiben. Das Dateisystem muss Hardlinks unterstützen.
2. Der Testempfänger liefert den Auftrag `job` für eine konkrete Fassung. Der vertrauenswürdige lokale Redaktionsaufruf bestätigt Ziel, Vorgänger und SHA-256 von `Redaktion.json` mittels `approveHandoff(job, 'publish', privateKey, receiptSha256)`. Das undurchsichtige Freigabeobjekt gilt nur im Prozess. Die Freigabe im Test ist simuliert. Ein Testschlüssel attestiert den Auftrag, er belegt keine menschliche Sprachprüfung.
3. `await queue.release(folder, job, approval, base, signal)` überprüft dieselben Redaktionsdateien wie die bestehende Freigabe, einschließlich aller Blockprüfsummen. Der Adapter liest die Quelle für den Datei-Hash einmal vollständig, prüft Dauer und Tonindex und bindet die Ton-ID an Datei und Index. Erst nach erneuter Prüfung wird der signierte Auftrag mit der freigegebenen SRT lokal in einer Transaktion gesichert. Ohne diesen Commit gibt es keine Versandbestätigung. Nach einem Abbruch davor die Freigabe mit demselben Ziel und Vorgänger erneut auslösen.
4. Die Übertragung an den lokalen Testempfänger und die anschließende Abfrage der aktiven WebVTT-Fassung laufen automatisch. Nur signierte Auftragsdaten und die freigegebene Ausgabe verlassen die Redaktion. Der Adapter bildet die erwartete WebVTT-Fassung getrennt aus dem Original und prüft Text und Zeiten bytegenau. Keine Rohtranskripte, Filmpfade, Bearbeitungsvermerke oder privaten Schlüssel in der Versanddatenbank. Sie enthält vertraulichen Klartext und gehört nicht ins Repository.
5. Bei einem Neustart `await queue.resume(base, freshJob, signal)` mit neuen Rechten derselben Bindung aufrufen. Je Aufruf bis zu acht offene Aufträge nach Fälligkeit, ein Netzversuch zur Zeit. Ein unklarer Erfolg führt zuerst zur Leseprüfung. Nur bei ausdrücklich unbekanntem Vorgang erneut senden. Stufenweise Wartezeit mit zufälliger Streuung, spätestens nach sechs Versuchen `review`. `retry` ist ein bewusster Einzelversuch. Zum Stoppen das optionale Abbruchsignal auslösen, Rückgabe abwarten, dann `queue.close()`. Keine Abfrage im Leerlauf.
6. `status(id)` unterscheidet `pending`, `verified`, `superseded` und `review`. Ein Beleg gilt für den letzten bestätigten Stand. Für `not_required`, `withdraw` und `restore` ist eine gesonderte Entscheidung mit `approveHandoff` und `queueDecision` gefolgt von `resume` nötig. Beim Rückwechsel als viertes Argument den früher geprüften Beleg übergeben. Er bindet die Textrevision und beide Inhaltsprüfsummen. Konflikte zur Prüfung zurückgeben und niemals den erwarteten Vorgänger automatisch ersetzen.

Für den Betrieb fehlen die Anbindung an die echte Bedienoberfläche, dauerhafte Zuordnung zu Fassungen und Berechtigungen, Begrenzung der Historie sowie Tests mit dem tatsächlichen Datenträger und Wiederherstellung der Vertrauensbasis. Bei hartem Abbruch während der Erstanlage kann eine `.partial`-Datei im Testordner verbleiben. Eine erfolgreiche Prozessprobe erlaubt keine Aussage über Stromverlust.

## Änderungen sicher einordnen

Die Automatik vergleicht beim Wiederanlauf auch das Übersetzungsbackend. Ein Wechsel zwischen Ollama und llama.cpp erfordert eine neue Analyse, selbst wenn die Modell-ID gleich bleibt. Ältere Einträge ohne Backend behandelt die Automatik als Ollama-Ergebnis.

Mit [YAMNet](MUSIC.md) gilt Workflow 22, ohne die Gewichte Workflow 23. Die Prüfung verwendet dieselben WAV-Dateien wie Whisper. Der Status `music` geht in die Prüfliste und nicht in die SRT. Zusätzliche Viersekundenfenster und Wiederholungen zählen im Benchmark als Rechenzeit ohne zusätzliche Filmzeit.

Bei geringer Sprachsicherheit unter 0,75 prüft der Worker Abschnitte ab zwölf Sekunden und mindestens 40 Zeichen ohne Musikmarkierung erneut. Die Wahrscheinlichkeit stammt aus der passenden Eingabe im Whisper-Protokoll. Ohne diesen Wert greift diese Heuristik nicht. Drei bis fünf Viersekundenfenster decken den Kern lückenlos ab. Stimmen alle mit mindestens 0,70 für dieselbe andere Sprache, erfolgt ein neuer Durchlauf mit dieser Sprache. Konflikte mit Deutsch bleiben zur Prüfung offen. Die ursprüngliche Fassung bleibt im Clip-Cache erhalten. `probe-*.json` und `retry-*.json` trennen Kontrollen und Neudekodierungen.

Vor der Entwurfserstellung prüft dasselbe lokale Sprachmodell bis zu zehn übersetzte Zeilen in einer zweiten Anfrage. Nur Original, Übersetzung und ID gehen an die lokale Schnittstelle. Geprüft werden die IDs, Reihenfolge und zulässigen Urteile. Fehlerhafte Antworten brechen den Auftrag vor der Fertigmeldung ab. Der Cache `audit-*.json` ist an Eingaben, Workflow, Backend und Modell gebunden. Abweichende Ziffernfolgen, negative Modellurteile, sehr kurze Wiederholungen und erkennbare zusammengehörige Teilsätze mit offenen Stellen bleiben in der Prüfliste. Ein Modell kann seinen eigenen Fehler wiederholen. Die [redaktionelle Einzelprüfung](../WORKFLOW.md) ist daher zusätzlich erforderlich.

- Bei einer Änderung der Erkennung, Modellanweisung, Antwortvalidierung oder Ergebnisstruktur die Cache-Schlüssel, die Workflow-Version und `isComplete` prüfen. Teste unveränderte, beschädigte und veraltete Eingaben separat.
- Bei einem neuen Status auch die Zählung in `auto.mjs`, Filter und Schaltflächen im Monitor, Wiederanlauf sowie Protokolle prüfen.
- Beim Schreiben einer Untertiteldatei Quelle, eindeutigen Zielnamen und zwischenzeitliche Änderungen erneut prüfen. Ein erneuter identischer Freigabeversuch muss ohne Datenverlust möglich bleiben.
