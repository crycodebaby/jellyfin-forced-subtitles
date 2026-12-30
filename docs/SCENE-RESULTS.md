# Erkennung mit Filmszenen und Kontrollproben

## Technische Gegenprobe der Wertung v3

30. Dezember 2026, ausgehend von `6927124`. Der bestehende Worker und die v2-Wertung sind bytegleich geblieben. Die unabhängige Referenzprüfung bestätigte einschließlich Vulkan-Vergleich die früheren Fehlwertungen. Dieselben künstlichen Fehler blockieren in [v3](SCORING-V3.md) die technische Abnahme.

| Feste Gegenprobe | Streng v2 | v3 | Befund |
| --- | --- | --- | --- |
| Eine passende Sekunde | 0 | 0 | Technischer Treffer, Bedeutung offen |
| Eine Sekunde Referenz, zehn Sekunden Vorschlag | 0 | 2 | 9.000 ms Überhang |
| Zehn Sekunden Referenz, eine Sekunde Vorschlag | 0 | 2 | 9.000 ms ungedeckt |
| Zwei identische Vorschläge für eine Sekunde | 0 | 2 | Mehrdeutige Zuordnung, eine Dublette |
| 200 ms passende Antwort mit 1.000 ms Anzeige | – | 0 bei Stille, 2 bei deutschem Anschluss | 800 ms Leseverlängerung, ohne separate Anzeigevorgabe keine Aussage zur redaktionellen Endzeit |

Eine unabhängige technische Prüfung verglich die Zuordnung in 2.500 künstlichen Fällen mit einer vollständigen Suche und prüfte 1.867 Zeitkombinationen. Aus den Gegenbeispielen entstanden zusätzliche Regressionstests. Zwei einzeln tolerierte Zeitabweichungen dürfen zusammen keine halbe Sekunde Anzeige kosten. Eine 200-ms-Äußerung muss auch in einer Zusammenfassung abgedeckt sein. Eine akzeptierte Teilung mit einer Lücke von zwei Sekunden innerhalb von zehn Sekunden Rede scheitert trotz insgesamt 80 % Abdeckung.

Die Nachprüfung mit 1.200 künstlichen Teilungen bestätigte die Messung der inneren Lücken. Die 250-ms-Grenze gilt je Lücke. Bei zwölf Sekunden Rede können drei Lücken von je 250 ms mit ausgewiesenen 750 ms Verlust noch bestehen. Die acht unabhängigen Vertragsfälle für französisch-deutsch-französischen Sprachwechsel bestanden. Die zwei technisch passenden Zeilen der Kontrolle behalten beide eine offene Bedeutung.

Eine abschließende unabhängige Gegenprobe wies 32 Varianten unsichtbarer Zeichen in Quelle und Ziel zurück. 36 formatierte Kurzantworten mit mehreren Schriften bestanden. Der Test unterschied außerdem 20 von 21 Zeichen pro Sekunde und 84 von 85 Zeichen insgesamt. Für die Textprüfung bleibt die tatsächliche Darstellung im Player offen.

### Gemessene Audiokontrollen

Node 24.21.0 unter Windows x64, FFmpeg 9.0.2, Whisper large-v3-turbo-q5_0 auf Vulkan, Workflow 22 und YAMNet. Die Modellliste, Übersetzung und Bedeutungsprüfung waren simuliert. Ein Testskript übernahm jede angefragte Textzeile als fremdsprachigen Vorschlag. Es liegt keine echte lokale Übersetzungsantwort für diese Messung vor.

Die acht Szenen von `tools/scene-controls.mjs` liefen mit elf bestätigten GPU-Gruppen durch. Die vor dem Lauf erzeugte technische Referenz hat SHA-256 `9b07379af0ef957f633089009d6b4654ffcd3d0f9fb9a5003ec0bbfdd6cac8c9`. Originale, Szenenpfade und Prüflisten bleiben lokal. Mehrere Fälle teilen Tonmaterial. Es handelt sich um Gegenproben ohne unabhängige Filmhörreferenz.

In den letzten zwei Durchgängen stimmten Konfiguration und die fünf Stufenprüfsummen je Szene überein. Die Offline-Wiederholung des letzten Laufs lieferte denselben vollständigen JSON-Bericht. SHA-256 der Regeln war `b03f1be8dd1fdc08477f8bdf08756cf3725902a4ccae5e2256a395b10eb3e2dc`, der drei Wertungsmodule zusammen `215a2c16b1a26547d79ffc86cbb0efcc98bae656d9dfddf39bf7b6cd3d693047`. Auch die beiden Fehlalarme bestanden die separate technische SRT-Prüfung der sechs vorhandenen Entwürfe. Eine gültige SRT-Struktur sagt nichts über den tatsächlichen Übersetzungsbedarf aus.

| Eingabe | Beobachtung |
| --- | --- |
| Konstantes Satzzeichen, 11.999 / 12.000 / 12.001 ms Zeilenlänge | Erst die dritte Zeile bleibt wegen geringer Textdichte offen. |
| Sprachprobe mit angefügter Stille, 19.999 / 20.000 / 20.001 ms Quellenlänge | Derselbe Vorschlag von 0 bis 10.400 ms. Erst im dritten Fall drei kurze Proben und eine positive Sprachbestätigung. Eine weitere Zeile bleibt offen. |
| Je 11 s rosa Rauschen, Seeds 1205 und 1206 | Ein Zeichen ohne Buchstaben bzw. zehn Zeichen mit acht Buchstaben. Beide werden mit der Simulation zu Fehlalarmen. Separat jeweils 0 von 22 Frames mit Sprachwert ab 0,42. |
| Je 40 s Rauschen mit denselben Seeds | Zwei textarme Zeilen je Fall zur Prüfung. Keine kurze Gegenprobe, da vorher keine direkten Kandidaten übrig blieben. |
| 40 s Rauschen mit Sprachprobe von Sekunde 15 bis 26 | Zeilen 0–22, 18–23 und 23–26 s, davon die mittlere im Zeitkonflikt. Alle drei hatten `speechConfirmed`. Die erste enthielt 13 von 45 Frames mit Sprachhinweis, begann aber 15 s vor der eingesetzten Sprache. Elf kurze Proben. |

**Ergebnis der acht Szenen.** Technisch vollständiger Lauf mit Code 2. Zwei reine Fehlalarme, ein Übergriff in einen Negativbereich, drei nicht zugeordnete Vorschläge einschließlich der zwei Fehlalarme und sechs offene Zeilen. Alle sieben direkten Vorschläge haben ungeprüfte Bedeutung und keine unabhängig bestätigte Zielsprache. Die ersten drei Referenzen umfassen bewusst die vollständige elfsekündige Datei. Das um 600 ms frühere Ende überschreitet die vorläufige Toleranz. Daraus folgt kein Beleg für ein fehlendes Wort. Im Mischfall lässt das eindeutig zugeordnete Paar 4.000 ms offen, die Vereinigung aller direkten Vorschläge nur 1.000 ms. Die weitere Zeile darf ohne Einzelprüfung den ersten Treffer nicht ergänzen.

Einzelne kurze, auch nichtlateinische Antworten wurden in Regeltests als künstliche Erkennungszeilen geprüft. Die gleichbleibende Sprache mit und ohne Störsignal ist keine unabhängige Hörkontrolle. Die [französische Blindprüfung](BLINDTEST.md), echte Übersetzung, tatsächliche Playerzeiten und [CUDA-Vergleich](GPU-COMPARISON.md) bleiben offen. Es wurde kein neuer Audiofilter aktiviert.

## Geräuschkontrollen am 30. Dezember 2026

**Entwicklungstest mit simulierter Übersetzung.** Ausgangsstand `06b1cc5f`, Szenenwertung 2. Die automatische Spracherkennung blieb unverändert. Im Worker kam nur der Export von `inspect` für den Tonspurtest hinzu. Windows x64, PowerShell 7.7.0, Node 24.21.0, FFmpeg und FFprobe 9.0.2, RTX 5070 Ti, Vulkan, Whisper large-v3-turbo-q5_0, Gruppengröße 16. Die Modellliste, Übersetzung und Bedeutungsprüfung lieferte `fakeOllama` aus `tests/pipeline.test.mjs`. Diese Simulation erklärt jede an sie übergebene Textzeile zum fremdsprachigen Vorschlag und bestätigt deren Bedeutung.

Zwei getrennte Quellkopien mit leeren Caches und derselben vorab festgelegten Tonbasis. Workflow 22 mit YAMNet und ONNX Runtime 1.22.0, Workflow 23 ohne `tools/music/yamnet.onnx`. Der Szenentest setzt `JFS_MUSIC_DIR` selbst. Ein Wechsel allein über die Umgebung hätte hier keinen Vergleich ergeben. Je Quelle ein Fenster über die ganze Dauer, Start 0, Stream 0.

| Tonbasis | Referenz | Mit YAMNet | Ohne YAMNet | Sprachframes ab 0,42¹ |
| --- | --- | --- | --- | --- |
| Mitgelieferte Sprachprobe, 11 s | `foreign` | hit | hit | 21/22 |
| Digitale Stille, 5 s | `silence` | review | review | 0/10 |
| Rosa Rauschen, 11 s | `noise` | falseAlarm | falseAlarm | 0/22 |
| Dieselbe Sprachprobe plus Rauschen, 11 s | `foreignOverNoise` | hit | hit | 21/22 |

¹ Separater Aufruf von `musicFrames` auf den WAV-Dateien. Kein Frame erreichte 0,45 für Musik. Diese Probe enthält weder Musik noch Gesang. Sie belegt keine Wirkung des Filters auf Liedtext oder verdeckte Sprache.

Alle acht GPU-Analysen liefen technisch durch. Die vier `reviewDigest`-Paare stimmten überein. Für die saubere Sprachprobe war auch der Vergleich mit dem ursprünglichen Szenentest identisch. Beide strengen Läufe endeten mit Code 2. Der Worker hielt die stille Stelle wegen fehlenden Tonsignals zurück. Im Rauschen lieferte Whisper ein Zeichen, das die simulierte Übersetzung als Dialog verarbeitete. Alle sechs Entwürfe bestanden `Test-FilmSubtitles.ps1`, einschließlich beider Fehlalarme. Ob ein echtes lokales Übersetzungsmodell daraus einen Untertitel erzeugt, ist offen. Die Summen der Szenenlaufzeiten betrugen 12,860 s und 11,245 s. Die kleine, teilweise identische Stichprobe erlaubt keine Aussage über Durchsatz oder Trefferquote.

**Wiederholung.** Verwende die geprüfte `samples/jfk.wav` aus dem Setup. Erzeuge in einem leeren Testordner mit FFmpeg je eine WAV-Datei mit `-f lavfi -i anullsrc=r=16000:cl=mono:d=5` und `-f lavfi -i anoisesrc=r=16000:c=pink:a=0.08:d=11:s=1205`. Mische Sprachprobe und Rauschen in dieser Reihenfolge mit `-filter_complex amix=inputs=2:duration=first:normalize=0`. Ausgabe jeweils `-c:a pcm_s16le`. Verwende für die Simulation ausschließlich im Testprozess die Modellkennung `test:local` und die über `NODE_OPTIONS` vorgeladene Testfunktion wie im Pipeline-Test. Ein normaler Analyseaufruf ohne diese Simulation kann Ollama starten.

| Komponente | SHA-256 |
| --- | --- |
| Worker in beiden Varianten | `5ddef1708b455eda2c4bbbe5810eb542442edc18b7349b2ecc0054510ce64186` |
| Whisper | `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2` |
| YAMNet in Workflow 22 | `1510041dce24a2e9e84ec546807ac408ae496da6d1ed41bc3ccba649623f8e19` |
| Sprachprobe | `59dfb9a4acb36fe2a2affc14bacbee2920ff435cb13cc314a08c13f66ba7860e` |
| Stille | `44547681af2df1747597ae4ba64fed5b67b2a10d42769d03390734c323f7c96c` |
| Rauschen | `47eaa69a7b4a14d89590499909759ee005a611695cdae8340a3f336745bad104` |
| Mischung | `cfa990fad0b57b3e30439236c65882a2705cac329fe6fe98e23630ea5a1dfefd` |

**Tonspur vor der Erkennung.** Separate FFprobe-Probe mit künstlichen MKV-Dateien, je einem Video und vier stummen Audiospuren. Bei englischem Standardton, deutschem Kommentar und deutscher Audiodeskription wählte `inspect` die eindeutige deutsche Hauptspur 4. Bei englischem Standardton und unbeschrifteten Alternativen wählte die Automatik 1, bei zwei deutschen Kandidaten 2. Ohne Automatik verlangten beide mehrdeutigen Fälle eine manuelle Auswahl. Ein expliziter Index 4 wurde übernommen. Die tatsächliche Sprache bleibt bei diesem Metadatentest unbekannt. Die Auswahlregel wurde beibehalten.

## Frühere Filmversuche

**21. Dezember 2026 · Windows · Whisper Vulkan**

Diese Messungen zeigen, welche Vorschläge die Anwendung in ausgewählten Zeitfenstern erzeugt. Wie viele fremdsprachige Dialoge sie in einem vollständigen Film übersieht und wie viele Übersetzungen inhaltlich stimmen, ist offen. Der [Bewertungsplan](EVALUATION.md) trennt diese Fragen.

## Segmentierung mit Workflow 5

Beim Standardlauf kamen für 13 von 20 markierten fremdsprachigen Zeitfenstern deutsche Vorschläge zustande. Die übrigen sieben lagen zur Prüfung vor. Vier der 18 deutschen Fenster erforderten ebenfalls eine Prüfung. Unter den markierten deutschen Fenstern gab es keinen automatischen Fremdsprachenvorschlag.

### Versuchsaufbau

Sechs Ausschnitte mit insgesamt 260 Sekunden Ton, darunter dieselbe Szene auf zwei Tonspuren. Die 38 Zeitfenster wurden anhand vorhandener Transkripte und Tonspuren ausgewählt. Die lokale Verarbeitung nutzte `ggml-large-v3-turbo-q5_0.bin` und `qwen3.5:9b-q8_0` über llama.cpp. Beide Läufe verwendeten echte Spracherkennung und Übersetzung. Die [Auswertungsregeln](TESTING.md#referenzfenster-auswerten) bewerten eine zeitliche Zuordnung pro Fenster.

| Messgröße | Standard | Kürzere Whisper-Segmente |
| --- | ---: | ---: |
| Fremdsprache mit Vorschlag | 13 von 20 | 17 von 20 |
| Fremdsprache zur Prüfung | 7 von 20 | 3 von 20 |
| Deutsche Fenster mit ausschließlich deutscher Einstufung | 14 von 18 | 13 von 18 |
| Deutsch zur Prüfung | 4 von 18 | 5 von 18 |
| Falsche Vorschläge in deutschen Fenstern | 0 | 0 |
| Fremdsprache ausschließlich als deutsch eingestuft | 0 | 0 |
| Fenster ohne passende Erkennung | 0 | 0 |
| Technische Fehler | 0 | 0 |
| Summe der Szenenlaufzeiten | 72,079 s | 78,209 s |

Die Variante mit `--max-len 64 --split-on-word` lieferte vier zusätzliche direkte Vorschläge. Beim Gegenlesen erschwerten die kürzeren Satzfragmente die sinnvolle Übersetzung. Die Standardeinstellung bleibt deshalb erhalten.

## Gruppengröße mit Workflow 5

Ein eigener Durchlauf verglich denselben 320-Sekunden-Ausschnitt bei acht und 16 Abschnitten pro Whisper-Aufruf. Die Gesamtzeit enthält auch die Verarbeitung außerhalb der beiden separat gemessenen Arbeitsschritte.

| Gruppe | Aufrufe | FFmpeg-Vorbereitung | Whisper | Gesamtzeit | Filmminuten je Rechenminute |
| --- | ---: | ---: | ---: | ---: | ---: |
| 8 | 2 | 0,590 s | 21,147 s | 43,378 s | 7,38 |
| 16 | 1 | 0,592 s | 14,222 s | 35,488 s | 9,02 |

Beim Vergleich von `test-85F0Dk` und `test-94qiLt` waren alle 86 Zeilen in Start, Ende, Originaltext, Sprache, Status und deutschem Text identisch. Die größere Gruppe sparte in diesem Einzelvergleich 7,890 Sekunden oder 18,2 Prozent der Gesamtzeit. Beide Durchläufe enthielten bei Sekunde 198 denselben fehlerhaften russischen Musikhinweis. Identische Ergebnisse belegen daher nur die Reproduzierbarkeit. Die vier markierten deutschen Fenster dieses Laufs erfassen nicht alle Fehler im Ausschnitt.

## Wiederholung mit Workflow 6

Der Lauf `test-3SFXjc` kombinierte die sechs kurzen Ausschnitte mit der 320 Sekunden langen deutschen Tonpassage. Die sieben Analysen umfassten insgesamt 580 Sekunden einschließlich teilweise überlappenden Materials. Die Summe der Szenenlaufzeiten betrug 104,151 Sekunden.

| Referenz | Direkter Vorschlag | Zur Prüfung | Als deutsch eingestuft | Ohne passende Zeile |
| --- | ---: | ---: | ---: | ---: |
| Fremdsprache, 20 Fenster | 13 | 7 | 0 | 0 |
| Deutsch, 22 Fenster | 0 | 5 | 17 | 0 |

Alle sieben Szenen liefen ohne technischen Fehler durch. In der langen deutschen Passage erzeugte die Analyse aus 86 Zeilen keinen direkten Untertitelvorschlag. Die zuvor auffällige Zeile bei Sekunde 198 ging wegen eines möglichen Musikhinweises zur Prüfung. Bei Sekunde 218 löste wenig Text über eine lange Tonpassage ebenfalls einen Prüfhinweis aus. Beide Stellen bleiben damit zum Gegenhören sichtbar.

Die 42 Referenzfenster summieren sich auf 201,9 der 580 verarbeiteten Sekunden, also 34,8 Prozent. Die restlichen 378,1 Sekunden gehen nicht in die Fensterwertung ein. Zwei Paare deutscher Fenster teilen sich jeweils eine erkannte Zeile. Die 42 Ergebnisse zählen daher Fenster, keine unabhängigen Äußerungen. Die sieben fremdsprachigen Prüffälle enthalten noch keinen direkten Übersetzungsvorschlag für den Entwurf.

## Englische Tonspur und Wahl der Gruppengröße

Für den zweiten Vergleich lief unter Workflow 6 ein 320-Sekunden-Ausschnitt der englischen Tonspur in umgekehrter Testreihenfolge. Zuerst lief die größere Gruppe. Der `reviewDigest` war für alle 60 Ergebniszeilen beider Durchläufe identisch.

| Gruppe | Laufkennung | FFmpeg-Vorbereitung | Whisper | Gesamtzeit | Filmminuten je Rechenminute |
| --- | --- | ---: | ---: | ---: | ---: |
| 16 | `test-CvSIBI` | 0,591 s | 13,008 s | 65,427 s | 4,89 |
| 8 | `test-3ZURZX` | 0,590 s | 20,011 s | 72,064 s | 4,44 |

Die größere Gruppe sparte 6,637 Sekunden oder 9,2 Prozent der Gesamtzeit. Beide Vergleiche zeigten kürzere Laufzeiten bei gleichen Ausgaben innerhalb des jeweiligen Paars. Die Entwicklungskopie verwendet daher standardmäßig 16 Abschnitte je Whisper-Aufruf. Die Laufzeiten stammen von einem Rechner und jeweils einem Durchlauf pro Konfiguration und Tonspur. Vergleiche die Tonspuren wegen der unterschiedlichen Dialoge und Workflow-Versionen nur innerhalb eines Messpaars.

Beide englischen Läufe lieferten für vier markierte Fenster mit zusammen 32 Sekunden einen Vorschlag. Jeweils 21 weitere Vorschläge lagen außerhalb der Fensterwertung. Dort kann sowohl gewünschter Dialog als auch ein Fehlalarm vorliegen. Die vier Fenster erlauben keine Aussage über diese 21 Vorschläge.

## Pause bei laufender Übersetzung

Im separaten Test mit echter Übersetzung bestätigte die Warteschlange eine Pause nach 798 Millisekunden. Der nächste Start verwendete die vorhandene Whisper-Gruppe erneut. Es blieben sechs Vorschläge und zwei unklare Stellen. Auch die Wiederholung benötigte keinen weiteren Whisper-Aufruf. Die Ergebnisse blieben zur Prüfung im Testordner. Es wurde keine Untertiteldatei veröffentlicht.

## Bedeutungsprüfung und Sprachwahl am 21. Dezember 2026

Der Lauf `test-v3ByBp` prüft Workflow 22. Zehn Ausschnitte aus vier Filmen, 147 Sekunden Ton und 40 Hörmarken. Fünf Ausschnitte waren bereits bekannt, fünf kamen in dieser Arbeitsrunde hinzu. Für den abschließenden Wiederholungslauf wurden zwei zuvor unmarkierte kurze Antworten ergänzt. Die Stichprobe enthält zur Entwicklung verwendete Szenen und fest gewählte Tonspuren. Sie erlaubt keine Hochrechnung auf eine Bibliothek.

| Hörmarke | Passende Fenster | Zur Prüfung | Gesamt |
| --- | ---: | ---: | ---: |
| Fremdsprache | 22 | 5 | 27 |
| Fremdsprache über Musik | 5 | 3 | 8 |
| Gesang | 3 | 0 | 3 |
| Instrumentalmusik | 2 | 0 | 2 |

Der strenge Lauf endet mit Code 2. Die 48 Zeilen verteilen sich auf 30 Entwürfe, zwölf offene Zeilen und sechs Musikmarkierungen. 15 Entwürfe haben Lesewarnungen. Vier Zeilen treffen mehrere Fenster. Kein Vorschlag außerhalb der Referenz, kein Musikfehlalarm und kein vollständig übersehenes markiertes Dialogfenster. Eine Fensterzuordnung beweist keine vollständige oder sinngenaue Übersetzung. Die Summe der Szenenlaufzeiten beträgt 107,063 Sekunden, inklusive Vorbereitung der kurzen Einzeltests.

Whisper large-v3-turbo-q5_0 lief über Vulkan, YAMNet lokal auf der CPU und Qwen3.5 9B Q8_0 über llama.cpp b13565. Dasselbe Modell prüfte die Bedeutung in einer getrennten Anfrage. Von 40 geprüften Übersetzungen hielt es fünf zurück. Der unabhängige Gegenprüfer bestätigte am Prüflauf `test-Yg3YRU` alle fünf Fälle. Betroffen waren ein entstelltes Bild, eine Sinnverschiebung von Verzögern zu Verhindern, ein fehlerhaft transkribierter Gegenstand, eine grammatisch falsche Frage und eine französische Redewendung. Weitere Sperren betreffen Anrede, niedrige Konfidenz, Satzanschlüsse und eine sehr kurze Wiederholung.

### Gegenbeispiele und Grenzen

- In der französischen Szene bei Sekunde 430 lieferte Whisper mit automatischer Sprachwahl Englisch trotz hoher Wortkonfidenz. Vier lückenlose Hörproben erkannten Französisch. Die Neudekodierung korrigierte die Sprache. Ein zusätzliches Ja von 140 ms blieb außerhalb des Entwurfs. Die Übersetzung der zweiten Aussage als Selbstbehinderung statt Verlegenheit passierte die Modellprüfung trotzdem. Die manuelle Referenz gibt wieder, dass es dem Sprecher peinlich wäre, so schlecht weiterzusprechen.
- In der Chorszene bei Sekunde 798 wurde der musikalische Anfang im ersten Versuch übergangen. Im letzten Lauf wurde er getrennt erkannt. Die anschließende Rede über vier Hörmarken bleibt maschinell eine einzige zu lange Zeile.
- Die zwei redaktionell erstellten Vergleichsfassungen unter `runs/music-evaluation/reference-430.srt` und `reference-798.srt` umfassen zusammen acht Blöcke mit höchstens 15,98 Zeichen pro Sekunde. Die technische FFmpeg-Prüfung bestand. Diese Fassungen wurden von Hand geschrieben.
- `node tools/qa-challenge.mjs` hielt in beiden Anordnungen alle fünf absichtlich falschen Übersetzungen zurück. Bei geänderter Reihenfolge sperrte es zusätzlich eine richtige Kontrollzeile. Daher Exitcode 2. Einzelne Fehlerkategorien waren ungenau. Keine Modellentscheidung ersetzt die Einzelprüfung im Editor.

Die bereinigten Messdaten liegen lokal unter `runs/music-evaluation/`. Für die nächste Runde bisher ungenutzte Sprachwechsel innerhalb eines Kontrollfensters, deutsche Negativkontrollen und längere Dialoge mit wechselnder Anrede verwenden. Die gewählte Spur, offene Zeilen und die inhaltliche Bewertung getrennt berichten.

## Musik und Dialog am 21. Dezember 2026

22 Ausschnitte mit 279 Sekunden echtem Filmton. Die 50 Referenzfenster wurden nach Gehör markiert. Verwendet wurden Whisper large-v3-turbo-q5_0, YAMNet und Qwen3.5 9B Q8_0 über lokales llama.cpp. Der Gesamtlauf enthält bereits zur Abstimmung verwendete Szenen.

| Referenz | Fenster | Passende automatische Zuordnung | Zur Prüfung |
| --- | ---: | ---: | ---: |
| Gesang | 9 | 8 | 1 |
| Instrumentalmusik | 4 | 4 | 0 |
| Deutsche Sprache | 10 | 7 | 3 |
| Fremdsprache ohne Musik | 16 | 14 | 2 |
| Fremdsprache über Musik | 11 | 6 | 5 |

Der strenge Gesamtlauf `test-f5IxYg` scheitert. Kein automatischer Fehlalarm in den markierten Negativfenstern, kein vollständig verfehltes Dialogfenster. Elf Prüfentscheidungen, 13 Lesbarkeitswarnungen und sechs Zeilen mit mehreren Fensterzuordnungen bleiben. Ein zusätzliches französisches Dankeschön außerhalb der Referenz wurde mit „Danke.“ übersetzt. Ein Fenstertreffer bestätigt weder jedes Wort noch die Bedeutung. Vor der Musikprüfung erzeugten vier Gesangsszenen sechs falsche Vorschläge im ersten Vergleich mit acht Ausschnitten.

Die letzten fünf Ausschnitte wurden zuerst separat in `test-6tHcJh` geprüft. Alle 14 Fenster waren passend zugeordnet. Die unabhängige Prüfung von 13 deutschen Vorschlägen fand sechs Lesbarkeitswarnungen, eine falsche Anrede, ein misslungenes Bild und eine Verwechslung von Verzögern und Verhindern. Eine Einblendung lief rund drei Sekunden nach. Die zwei manuell überarbeiteten SRT-Referenzen bestehen die technische Prüfung mit höchstens 18,84 Zeichen pro Sekunde. Das ist keine automatische Korrektur.

### Nachprüfung der Anrede

Eine geänderte Modellanweisung mit Zeichenbudget wurde nach dem Vergleich verworfen. Sie verbesserte die französische Anrede, ließ Bedeutungsfehler bestehen und verschlechterte eine japanische Zeile. Workflow 13 hält ausgewählte förmliche deutsche Bitten bei vertraulichem Satzanfang im Französischen, Spanischen oder Italienischen für die Redaktion zurück. Die Regel deckt nur eine Teilmenge möglicher Anredewechsel ab.

Die erneute Auswertung der gespeicherten Modellantworten aller 22 Szenen änderte nur Szene 20, Zeile 5. Der erneute vollständige Audiolauf dieser Szene (`test-HtDKoZ`) bestätigte vier Treffer und einen Prüffall. Die falsche Anrede gelangte nicht mehr in den Entwurf. Eine Lesewarnung blieb. Damit ergeben sich nach der Nachprüfung 19 automatische Dialogtreffer und acht offene Dialogfenster bei insgesamt zwölf offenen Fenstern. Die bereinigten Berichte liegen lokal in `runs/music-evaluation/`. Die Tabelle oben dokumentiert den ursprünglichen Gesamtlauf.

## Grenzen und nächste Prüfung

Die Auswahl anhand bestehender Transkripte kann vollständig überhörte Dialoge auslassen. Die Fensterwertung verlangt mindestens die Hälfte der kürzeren Zeitspanne als gemeinsame Zeit und für einen Treffer mindestens einen als fremdsprachig eingestuften Vorschlag mit deutschem Text. Sie bestätigt weder die Vollständigkeit des Satzes noch seine Bedeutung. Beim Prüfen fielen Fehler bei Grammatik, Namen, Titeln und japanischen Wendungen auf.

Für den nächsten Vergleich sollten bisher ungenutzte Sprachwechsel direkt nach dem Ton markiert werden, bevor eine Transkription vorliegt. Prüfe jede Übersetzung auf Aussage, Sprecher, Namen, Anrede und Verneinung. Werte ausgelassene Wörter und fehlende Dialoge separat aus. Bei wiederholten Szenen getrennt nach Tonspur berichten.

Die Laufkennungen `test-sHEUmH` und `test-HMcxUB` bezeichnen Standard und Vergleich. Dokumentiert sind aggregierte Ergebnisse. Private Medienkopien und Rohprotokolle gehören nicht zum Repository.

### Was sich aus den gespeicherten Berichten nachprüfen lässt

Die sieben bereinigten JSON-Berichte unter `runs/scene-metrics-20261221/` enthalten Dauer, Laufzeit, Fensterwertungen und Modellangaben. Für die zwei englischen Messungen enthalten sie zusätzlich Gruppengröße, Prüfsummen, Zeilenzahl und die Zahl der Vorschläge außerhalb der Fenster. Die Einzelzeiten für FFmpeg und Whisper, der frühere Vergleich der 86 deutschen Zeilen, die beiden Prüfgründe bei Sekunde 198 und 218 sowie der Pausentest stammen aus der damaligen Laufprüfung. Die bereinigten Fensterberichte allein reichen für deren Wiederholung nicht aus.
