# Testplan und Aussagekraft

[Einstieg](../AGENTS.md) · [Architektur](ARCHITECTURE.md) · [Offene Nachweise](HANDOFF.md)

Arbeite in PowerShell 7 auf Windows x64, im Stamm einer isolierten Projektkopie. Nutze ausschließlich eigene Testdaten. Die echte Mediathek und die pausierte Warteschlange bleiben unberührt.

## Whisper Studio

### Dialogprüfung ohne neue Inferenz

Die beiden unabhängig verfassten Sätze mit jeweils 52 künstlichen Sprachpaaren sind durch Prüfsummen in den Referenzdateien fixiert. Der Erzeuger erhält nur Sprachcode und beide Texte. Die Vergleichsprüfung ergänzt für beide Varianten ein simuliertes positives Audit. Gezählt werden Warnungen bei problematischen und bei korrekten Paaren. Unsichere Beispiele bleiben eine eigene Gruppe. Der erste Satz wurde zur Weiterentwicklung herangezogen. Der zweite war bis zum ersten Vergleich zurückgehalten und ist jetzt ebenfalls bekannt. Für eine neue blinde Bewertung andere Beispiele verwenden.

```powershell
node --test tests/studio-dialog.test.mjs tests/studio-provenance.test.mjs
node --test --test-concurrency=2 "--test-skip-pattern=^(real Vulkan audio|CLI round trip on synthetic silence|WPF and the real CLI reopen)" "tests/*.test.mjs"
node tools/studio-dialog-report.mjs $versuchsordner $vorherGesicherterHash
```

Der letzte Befehl verwendet ausschließlich die gespeicherten JSON-Dateien des [synthetischen Versuchs](STUDIO-AUDIO.md). Der externe Hash bezieht sich auf `studio-comparison.json`. Die frühere Erzeugung muss sich zuerst exakt wiederholen lassen. Dann werden dieselben Workerzeilen und Aktivitätsdaten mit der Dialogprüfung verarbeitet und gegen dieselbe v3-Referenz ausgewertet. Code 2 bleibt ein negatives technisches Qualitätsurteil. Code 1 bedeutet einen Fehler der Reproduktion. Die Gesamtsuite oben schließt zusätzlich zum Vulkan-Test die beiden Tests mit realer YAMNet-Inferenz aus.

`dialogInventory` zählt den Wechsel vom Worker zum Studio einmal je Zeilen-ID. Die Untergruppen für vorhandene deutsche Texte und für den französischen Erkennungshinweis sind Teilmengen. Der Modellstatus vor der Filterung lässt sich daraus nicht rekonstruieren. `withReason` zählt Zeilen mit Hinweisen. Die tatsächliche Zahl offener Entscheidungen hängt zusätzlich von der Redaktion ab.

`listeningGaps` liefert dem lokalen Prüfer die Lücken zwischen allen ursprünglichen Workerzeilen einschließlich Randzeiten. Überlappungen zählen einmal. Die aktivitätsgestützten Teilintervalle bleiben von nicht gemessener Zeit getrennt. Musik und zurückgestellte Zeilen gelten als vorhandene Zeilen. Unter ihnen verborgene Sprache ist mit dieser Methode nicht erkennbar. `workerGapMs` misst den ursprünglichen Leerraum, `shiftedGapMs` den zusätzlichen Leerraum nach Zeitverschiebungen. Beide unterscheiden sich von `draftGapMs`, das ausschließlich notwendige Referenzzeit ohne direkte Einblendung zählt. Die Ausgabe des Berichts enthält nur Summen und Prüfsummen.

### Sprachwechsel innerhalb einer Zeile und Zeitbezug

```powershell
node --test tests/studio-embedded.test.mjs tests/studio-aspect.test.mjs tests/studio-provenance.test.mjs tests/studio-ui.test.mjs
node --test "--test-name-pattern=^optional switch decision crosses" tests/studio-state.test.mjs
node tools/studio-dialog-report.mjs $versuchsordner $vorherGesicherterHash dialog-v2
```

Der Bericht ohne Versionsargument bleibt bei V1. V2 bindet zusätzlich `studio-turns.mjs` in den Konfigurationshash ein. Alle sechs neuen Referenzen sind synthetisch und durch je einen SHA-256-Wert im Modul fixiert. Verschiedene Prüfer entwarfen die Texte und Zeitmarken ohne Kenntnis der zu prüfenden Regel. Erwartung, Kennung und Szenentyp gelangen nur zur Auswertung. Die Gruppen sind jetzt bekannt. Für weitere Blindproben neue Daten verwenden.

**Übersehene Äußerungen.** 32 Fälle belegen jeweils die ganze Workerzeile. Die Lückenprüfung sieht daher keinen freien Zeitraum. Von acht als Deutsch eingestuften Zeilen mit fremdem Dialog stehen zwei zur Pflichtprüfung an, bei acht deutschen Kontrollen ebenfalls zwei. Alle sieben positiven und neun negativen Musikzeilen haben schon einen Prüfgrund. Sprachaktivität ab dem vorhandenen Wert 0,42 als zusätzlicher Auslöser würde alle sechs übrigen positiven und alle sechs übrigen negativen Deutschzeilen erfassen. Deshalb verworfen. Bei zwei Paaren sind die Beobachtungen trotz verschiedener Hörvorgaben identisch.

V1 und V2 erzeugen für diese 32 Fälle keine Einblendung. Von 16 notwendigen Äußerungen in 15 Zeilen erreichen sechs mit 2.465 von 7.300 ms keine Pflichtprüfung, darunter drei von sechs Antworten bis einschließlich 200 ms. Die optionale Textsuche findet hier keine weitere Zeile. Das Aktivitätsraster allein lässt 1.490 ms der Referenz unbedeckt. Auf 14 bereits prüfpflichtigen Zeilen begrenzen die Aktivitätsbereiche die Suche von 49.260 auf 25.220 ms. Sie enthalten dort alle 4.235 ms Referenz, aber 16 der 24 Teilbereiche enthalten keinen gesuchten Dialog. Bei acht eindeutigen Zuordnungen beginnen die Bereiche 5 bis 360 ms zu früh und enden 0 bis 370 ms zu spät. Dies sind Abweichungen künstlicher Suchfenster. Eine kürzere tatsächliche Hörzeit oder bessere Untertitelgrenzen sind damit nicht belegt.

**Freiwilliger Filter.** Alle Sprachcodes der beiden Textgruppen lauten Deutsch. Die vorherige Pflichtprüfung markiert hier keine Zeile. Die breite Wortsuche trifft auch den deutschen Imperativ „Tu es jetzt!“. Die engere Suche erscheint nur als Filter. Eine unmarkierte Worterwähnung wie der Titel „Ça va“ kann auch hier einen Fehlalarm erzeugen. Die letzte Tabellenzeile schließt alle Beispiele mit einem bereits bekannten, durch Satzzeichen getrennten Textteil aus.

| Textgruppe | Gefunden bei nötigem Dialog | Fehlhinweise auf Kontrollen | Markiert bei offenem Kontext |
|---|---:|---:|---:|
| Erste Gruppe | 6/25 | 0/23 | 0/8 |
| Zweite Gruppe | 4/20 | 0/20 | 0/8 |
| Davon ohne bekannte Textteile | 2/11 | 0/15 | 0/2 |

**Übersetzung.** Bei 26 fehlerhaften und 26 korrekten neuen Umschreibungen warnt V1 in 12 bzw. 13 Fällen. Die breite Satzteilregel erhöht beides auf 18 bzw. 19. Von vier unklaren Paaren markiert jede Variante eines. Der Zusatzalarm bei „Non, ce n’est pas la peine.“ ist reproduzierbar. Auch ein freier Abgleich zeitlicher Verneinungen scheitert an Mengenangaben wie „nicht mehr als zwanzig Grad“. Beide Varianten bleiben im Testbereich.

V2 ergänzt nur einen Hinweis bei kurzen, parallel gebauten Aussagen oder Antworten. Für die strengere Auswertung entfallen alle bereits in früheren Übersetzungsgruppen vorkommenden französischen Quelltexte, auch bei anderer deutscher Übersetzung. Dazu werden Großschreibung, Leerzeichen und Interpunktion vereinheitlicht. Ein Paar zählt je Variante höchstens einmal. Die Zeilen mit eingeschränkter Auswahl sind Teilmengen.

| Zeitbezug | Fehler markiert V1 → V2 | Fehlwarnungen V1 → V2 | Unklar markiert V1 → V2 |
|---|---:|---:|---:|
| Erster Satz | 15 → 20 von 36 | 7 → 7 von 36 | 1 → 1 von 6 |
| Ohne bekannte Quelltexte | 15 → 18 von 34 | 7 → 7 von 34 | 1 → 1 von 6 |
| Zweiter Satz | 9 → 11 von 24 | 12 → 12 von 24 | 2 → 2 von 6 |
| Ohne bekannte Quelltexte | 9 → 10 von 23 | 12 → 12 von 23 | 1 → 1 von 3 |

Die 384 alten und neuen Textpaare durchlaufen zusätzlich beide Entwurfswege mit denselben simulierten Aktivitätswerten. Nur Hinweise und Version dürfen sich unterscheiden. Alle Übersetzungsvorschläge waren zuvor schon prüfpflichtig. Der WPF-Test mit echter Test-CLI beschränkt sich auf das Öffnen und Entscheiden in einer vorbereiteten temporären Datenbank. Die vorausgehende Analyse bekommt künstliche Messwerte. Keine Aussage zu echter ASR, Übersetzungsinferenz, privatem Filmmaterial oder zur Häufigkeit in der Bibliothek.

### Gleichlautende Rufe an der Fenstergrenze

```powershell
node --test tests/studio-assignment.test.mjs tests/studio-repeat.test.mjs
node --test "--test-name-pattern=^repeat probes" tests/studio-state.test.mjs
node tests/studio-repeat-report.mjs
```

Der Bericht akzeptiert keine Eingabepfade. Er liefert Summen und Prüfsummen, keine Texte. Unter `totals` stehen die Hauptvergleiche, unter `results` die Einzelgruppen und Störungen. Code 2 meldet Befunde in den Hauptvergleichen. Dazu zählen auch vorgegebene falsche Übersetzungen. Der Code bewertet keine Überlegenheit einer Variante. Code 1 bedeutet einen technischen Fehler. Eine bestandene Regression gibt keine Fassung frei.

**Versuch.** Vier getrennt erstellte und vor Auswertung per SHA-256 fixierte Gruppen enthalten 26 Basisszenen, 26 schwierige Gegenfälle, 24 Fälle mit versetzter Gegenlesung und 20 weitere mit kurzer Lesung innerhalb des ersten Zeitraums. Für die beiden Folgeversuche wurden jeweils neue Beispiele zurückgehalten. Jetzt sind alle bekannt. Weder Szenenklasse noch Sollzeiten oder Bedeutungsurteil gehen in die Erzeugung ein.

Je zwei gleichlautende französische Textkandidaten liegen bei 18.500–20.400 und 19.700–21.100 ms. Die Schnittzeit erreicht genau die Hälfte der kürzeren Zeile. Der Worker behält die erste Zeile. Bei 10 ms früherem zweiten Beginn bleibt das so. Bei 10 ms späterem Beginn bleiben beide erhalten. Das verdoppelt im Test die offenen Entscheidungen von 96 auf 192. Die Zahl der zeitlich eindeutig zugeordneten Vorschläge steigt von 46 auf 50. Keiner erfüllt beide Zeitkriterien.

**Messung.** `tools/studio-assignment.mjs` ordnet nach maximaler gemeinsamer Sprechzeit zu, jeden Vorschlag höchstens einmal. Die Referenzen dürfen sich überlagern. Gezählt wird die Zeit je Äußerung. Bei mehreren optimalen Lösungen bleibt die betroffene Zuordnung offen. Die fehlende Mindestzeit berücksichtigt auch die beste zeitliche Deckung in mehrdeutigen Fällen. Eindeutig gewonnene und verlorene Zeit stehen getrennt in `delta`. Eine unabhängige vollständige Aufzählung aller möglichen Teilzuordnungen in 1.854 kleinen Testfällen prüft dieses Verhalten.

Schon eine Millisekunde Schnitt kann eine Zuordnung ergeben. Die Spalte **Zeit passt** verlangt zusätzlich mindestens 80 Prozent Deckung in beiden Richtungen und höchstens 250 ms Abweichung je Grenze. Das sind die Sprechzeitkriterien aus v3. Lesedauer, redaktionelles Anzeigeende, Bedeutung und die vollständige v3-Abnahme bleiben getrennt. Für die 100 nötigen Äußerungen mit zusammen 44.530 ms Referenzzeit ergeben sich folgende Werte. Sieben unklare Szenen sind von der Treffer- und Fehlerzählung ausgenommen, ihr Prüfaufwand bleibt enthalten.

| Versuch | Eindeutig zugeordnet | Zeit passt | Davon Text korrekt | Zusätzliche Vorschläge | Fehlende ms | Überhang in ms | Offene Entscheidungen |
|---|---:|---:|---:|---:|---:|---:|---:|
| Aktueller Ablauf | 46 | 0 | 0 | 19 | 23.100 | 103.970 | 96 |
| Beide Lesarten behalten | 50 | 0 | 0 | 20 | 21.460 | 109.330 | 192 |
| Zwei getrennte Gegenlesungen als Zeitvorschläge | 51 | 8 | 5 | 30 | 21.240 | 90.080 | 114 |
| Beide Gegenlesungen müssen jeweils nur eine Zeile treffen | 46 | 0 | 0 | 21 | 23.100 | 101.180 | 98 |
| Einzelne spätere Gegenlesung ergänzen | 50 | 2 | 1 | 20 | 21.940 | 105.000 | 101 |
| Auf eine kürzere innere Gegenlesung begrenzen | 43 | 10 | 8 | 23 | 25.470 | 58.772 | 96 |

**Gegenbelege.** Im aktuellen Ablauf fehlen 52 Zuordnungen, zwei sind mehrdeutig. Von 19 zusätzlichen Vorschlägen liegen sechs in deutschen, fünf in musikalischen, fünf in Geräusch- und einer in einer als still gesetzten Szene. Zwei weitere liegen in Fällen mit nur einem nötigen Ruf. Gleiche Beobachtungen können ein Echo oder eine zweite Stimme bedeuten. Die Teilung bringt fünf weitere eindeutige Zuordnungen, aber elf zusätzliche Fehlvorschläge. Bei um 480 ms verspäteter Gegenlesung passt die Zeit bei keinem der acht zuvor passenden Fälle. In der späten Gruppe gewinnen zwei Zuordnungen zusammen nur 40 ms und dieselbe Beobachtung löst einen Fehlalarm in deutscher Rede aus. In der letzten Gruppe verringert das Kürzen den Überhang von 29.390 auf 2.100 ms, erhöht jedoch die fehlende Zeit von 4.220 auf 5.210 ms. Keine Änderung des Workers oder der Studio-Auswahl.

**Text und Sichtbarkeit.** Von 96 vorgegebenen Übersetzungspaaren sind 47 korrekt, 17 falsch und 32 offen. Von 46 eindeutig zugeordneten Vorschlägen im aktuellen Ablauf sind 34 korrekt, elf falsch und einer offen. Vier der elf falschen erhalten einen Texthinweis. In zwei künstlich zusammengesetzten Stapeln prüft WPF ohne sichtbares Fenster die Filter. Bei 96 offenen Entscheidungen stehen 28 unter **Auffällige Stellen**, bei 192 sind es 119. Mit **Noch zu prüfen** sind alle erreichbar. Eine Verschmelzung vor dem Import kann die Oberfläche nicht rückgängig machen.

**Grenzen und Wiederanlauf.** Echte Funktionen für Zusammenführung, Entwurf und Studio-Prüfung laufen mit simuliertem FR-Wortlaut, positiver Pegelprobe, Aktivität, Übersetzung und Audit. Auch die Negativfälle simulieren im Hauptvergleich falsche positive Signale. Die Gegenlesungen stammen aus derselben vorgegebenen Liste, jeweils auf das angeforderte Viersekundenfenster beschränkt. Leere und zeitversetzte Lesungen, zusammengefasste Wörter, fehlende Sprachaktivität, Musik, Nullpegel und zurückgestellte Audits werden getrennt gestört. Neue Zeitvorschläge bekommen eigene simulierte Prüfungen und keinen unabhängigen Sprachnachweis. Scheitert ein Teil, wird im Versuch der ursprüngliche Entwurf mit denselben Studio-Prüfungen verwendet. Der SQLite-Test trennt fehlende, vertauschte, beschädigte und leere Prüfdaten. Auch neu geschriebene lose Prüfdateien ändern eine gespeicherte Entscheidung nach dem Wiederöffnen nicht. Keine Aussage über reale Erkennungsraten oder menschliche Freigabe.

### Nachrückende Vorschläge

```powershell
node --test tests/studio-following.test.mjs tests/studio-ui.test.mjs
node --test "--test-name-pattern=^optional switch decision" tests/studio-state.test.mjs
node tests/studio-following-report.mjs
```

Der Bericht akzeptiert keine Eingabepfade. Er gibt Summen und Prüfsummen aus. Code 2 meldet unerwünschte Vorschläge, verfehlte Sprechzeit oder falsche Übersetzungen. Code 1 bedeutet einen technischen Fehler. Der Regressionstest ist erfolgreich, wenn er die bekannten Fehler wiederfindet.

Drei unabhängig entworfene, vor der Auswertung fixierte Gruppen enthalten 86 künstliche Paare über einer Fenstergrenze. Nur die beiden Zeitfenster und Textpaare gehen in den Versuch ein. Die zweite Lesart zählt als eigene Äußerung nur bei entsprechender Referenz. Die Erkennung als Französisch, Signalaktivität, Kontrolllesungen und Übersetzungsantworten sind simuliert. Zusammenführung, Entwurfswahl und Studio-Prüfung nutzen die vorhandenen Programmfunktionen. Es gibt keine Messung realer ASR oder Hörqualität.

Mit positivem Audit beider Zeilen ist kein zweiter Vorschlag ausgewählt. Sieben Paare verschmelzen bereits vor dem Audit. Bei den übrigen 79 fällt die Blockade der zweiten Lesart weg, wenn die erste vor der Entwurfserstellung zurückgestellt wird. Ein unsicheres Audit, Wortkonfidenz 0,69 und eine fehlende Kontrolllesung wurden **getrennt** simuliert. Die Ergebnisse für die zweite Zeile sind identisch. Bei einer im gespeicherten Entwurf bereits als `overlap` markierten Zeile löst die nachträgliche Studio-Prüfung diesen Wechsel nicht aus.

| Gruppe | Nötige zweite Zeile im Entwurf | Doppelt | Fehlalarm | Satzfragment | Unklar | Warnungen bei falschem Text¹ | Warnungen bei korrektem Text¹ |
|---|---:|---:|---:|---:|---:|---:|---:|
| Erste Gruppe | 10/12 | 3 | 4 | 4 | 3 | 2/3 | 0/7 |
| Transfer | 13/14 | 4 | 5 | 4 | 1 | 1/2 | 0/11 |
| Satzzeichen | 12/12 | 0 | 0 | 12 | 4 | 1/3 | 0/9 |

¹ Gezählt werden Sprach- und Bedeutungshinweise bei ausgewählten nötigen Zeilen. Eine Warnung kann auch einen anderen Aspekt betreffen. Alle Vorschläge erfordern eine Entscheidung. Unklare Fälle bleiben offen.

| Gruppe | Sprechzeit in ms | Verfehlt | Überhang | Zusätzliche Lesezeit | Voll / teilweise / ohne Schnitt / fehlt |
|---|---:|---:|---:|---:|---:|
| Erste Gruppe | 6.170 | 1.220 | 9.130 | 260 | 10 / 0 / 0 / 2 |
| Transfer | 6.960 | 1.930 | 6.160 | 2.400 | 10 / 1 / 2 / 1 |
| Satzzeichen | 15.200 | 0 | 0 | 500 | 12 / 0 / 0 / 0 |

Zeitbasis sind die vorgegebenen Sprechintervalle der 38 nötigen zweiten Antworten. Die drei zusammengeführten Antworten zählen vollständig als verfehlt. Bei zwei weiteren stimmt der Text, aber keine Millisekunde der erkannten Zeit trifft die Antwort. Die Anzeigeverlängerung zählt getrennt. Es fehlt eine unabhängige Referenz für das redaktionelle Anzeigeende.

**Gegenbelege.** Wortgleichheit kann sowohl einen zweiten Ruf als auch eine Wiederholung derselben Aufnahme bedeuten. Die Fortsetzungsregel mit Komma oder Auslassungspunkten markiert in den ersten beiden Gruppen alle acht Fragmente und keine nötige Antwort. In der dritten Gruppe erwischt sie acht von zwölf Fragmenten und ebenso acht von zwölf nötigen Antworten. Beide Regeln bleiben im Test. Für weitere Blindversuche neue Beispiele verwenden.

**Bedienung.** In 21, 23 und 27 Fällen fehlt die zweite Lesart in der Liste **Auffällige Stellen**, obwohl sie im Entwurf steht. Der WPF-Test prüft in allen 79 erhaltenen Paaren, dass man beide Lesarten von jeder Seite aus vergleichen kann. Er prüft Filtern, Aktualisieren, verspätete Rückmeldungen, Mehrfachüberschneidungen und manuelle Anzeigezeiten. Der separate Wiederanlauftest verwendet WPF, eine lokale Test-CLI und eine temporäre SQLite-Datenbank mit künstlichen Aktivitätsdaten. Er speichert genau eine Entscheidung und prüft die unveränderte Nachbarzeile nach erneutem Öffnen. Keine Sichtprüfung am Bildschirm oder Messung menschlicher Fehlerquoten.

### Überlappende Erkennungsfenster

```powershell
node --test tests/studio-edge.test.mjs tests/studio-provenance.test.mjs
node --test "--test-name-pattern=^new edge evidence" tests/studio-state.test.mjs
node tests/studio-edge-report.mjs
```

Der letzte Befehl liest nur die fest eingebundenen Kunstbeispiele und gibt Summen und Prüfsummen aus. Code 2 meldet konkrete Nachteile der pauschalen Übernahme. Ein fehlerfreier Regressionstest kann diese Nachteile bestätigen. Code 1 bedeutet einen technischen Fehler. Code 0 wäre keine Freigabe. Die vier unabhängig erstellten, mit SHA-256 fixierten Gruppen enthalten insgesamt 92 Szenen. Eingaben für die Auswertung sind jetzt bekannt. Für neue Blindversuche weitere Fälle zurückhalten.

Je zwei gleichlautende deutsche Lesarten kommen aus überlappenden 20-Sekunden-Fenstern. Der Versuch verwendet die vorhandenen Funktionen zur Zusammenführung, zur Verarbeitung der simulierten Übersetzungsantwort und zur Anzeigeprüfung. Die Zuordnung zur Sprache und die Audioaktivität wurden künstlich vorgegeben. Bei den 22 Rasterfällen erzeugt der Test zuerst versetzte Aktivitätswerte für beide Fenster und ruft die echte Zeit- und Hinweisauswertung auf. Die Modelle laufen dabei nicht.

Untersucht wird, was geschähe, wenn der beibehaltene Kern den Hinweis `mixedAudio` einer verworfenen Randlesart erhielte. Der Erzeuger sieht weder Szenenklasse noch Zielzeiten. Die vorgegebene fremde Äußerung zählt nur dann als zeitlich erreicht, wenn ihre Zeitspanne und die einer Pflichtprüfung einander tatsächlich schneiden. Vollständige und teilweise Überdeckung, verfehlte Zeit bei geöffneter Prüfung, fehlende Prüfung und Prüfungen negativer Szenen werden einzeln gezählt. Jede Zeile der Tabelle vergleicht den heutigen Stand mit dem Versuch.

| Gruppe | Ziel / negativ | Vollständig | Teilweise | Prüfung außerhalb | Ohne Prüfung | Negative Prüfungen | Erreichte Zielzeit in ms |
|---|---:|---:|---:|---:|---:|---:|---:|
| Erste Gruppe | 14 / 14 | 10 → 13 | 0 → 0 | 0 → 0 | 4 → 1 | 9 → 13 | 4.740 → 5.560 |
| Transfer | 13 / 13 | 3 → 5 | 1 → 4 | 1 → 2 | 8 → 2 | 5 → 11 | 1.570 → 3.270 |
| Verschobene Zeiten | 10 / 6 | 2 → 3 | 1 → 1 | 2 → 5 | 5 → 1 | 2 → 5 | 610 → 850 |
| Versetzte Raster | 12 / 10 | 0 → 1 | 0 → 0 | 0 → 0 | 12 → 11 | 1 → 1 | 0 → 420 |

Keine dieser deutschen Lesarten erzeugt einen Untertitel. Keine Sprech- oder Anzeigezeit verschiebt sich. Die zusätzliche Prüfung im Rasterversuch bleibt auch dann bestehen, wenn man alle Sprachwerte auf 0,015 setzt. Bei gleichbleibender Sprache und Musikwerten von 0,025 entfällt sie. Verschiebt man das ganze Musiksignal um 480 ms, bleibt sie bestehen. Die Zusatzprüfung beruht hier auf der Musik im Umfeld. Begrenzung auf vollständig enthaltene Randlesarten hilft in den ersten drei Gruppen nicht. Mit ausschließlich segmentnahen Aktivitätswerten entfällt auch der einzelne Rastertreffer.

**Hörbereich.** Bei den sieben zusätzlichen Prüfungen der Zeitgruppe enthalten die beibehaltenen Ausschnitte insgesamt 240 von 970 ms Zieldialog und 480 ms Nachbardialog bei 4.970 ms Gesamtlänge. Die Vereinigung beider Lesarten enthält 840 ms Zieldialog und 1.370 ms Nachbardialog bei 7.730 ms Gesamtlänge. Zwei Sekunden Kontext je Seite erfassen alle 970 ms und 2.580 ms Nachbardialog bei 32.970 ms Gesamtlänge. Diese Längen messen keine menschliche Bearbeitungszeit. Die ursprüngliche Randlesart gehört zudem nicht zum gebundenen Studioimport. Keine der Varianten wird als Zeitkorrektur verwendet.

**Deutscher Entwurf.** Eine getrennte Belastungsprobe verwendet die 54 bekannten französischen Textpaare aus `studio-aspect-transfer.mjs` mit künstlich erfolgreichem Audit und zweiter Spracherkennung. Bei ausschließlich am Rand gesetztem Mischhinweis entfernt die pauschale Übernahme alle 24 korrekten, alle 24 falschen und alle sechs unklaren Vorschläge aus dem Entwurf. Der Wortlaut bleibt in der Prüfung unverändert. Bei einem zweiten, überlappenden Vorschlag kann durch die Zurückstellung die zuvor blockierte Folgezeile nachrücken. Das ist eine Veränderung der Auswahl, keine Veröffentlichung.

**Wiederanlauf.** Ein geändertes Flag verändert den Schlüssel für die Übersetzungsantwort trotz gleicher Modellnachricht. Ein zusätzlicher Clip-Cache ändert dagegen keine bestätigte Studio-Fassung. Ändert sich das gebundene Prüfergebnis, entsteht ein neuer Auftrag. Die bisherige Freigabe ohne Spur war nach Wiederöffnung weder für die geänderte Quelle noch für die neu geprüfte Fassung verwendbar. Die Gegenstelle war simuliert und erhielt keinen Aufruf.

### Gegenprobe zu mehrteiliger Verneinung

`node --test tests/studio-polarity.test.mjs` vergleicht die bisherige Warnung mit drei zusätzlichen Regeln auf unabhängig formulierten Textpaaren. Jede Spalte enthält die Warnungen der bisherigen Variante. Die beiden neuen Sätze sind durch getrennte SHA-256-Werte eingefroren. Vor der Übernahme musste die neue Regel weitere Fehler erkennen, ohne zusätzliche Warnungen auf richtigen Kontrollpaaren auszulösen.

| Stichprobe | Dialog V1 | Satzteilfolge | Anzahl verneinter Teile | Nur Kurzantwort |
|---|---:|---:|---:|---:|
| 24 fehlerhafte mehrteilige Aussagen | 8 | 21 | 15 | 8 |
| 24 korrekte mehrteilige Aussagen | 5 | 5 | 5 | 5 |
| 6 offene Aussagen | 1 | 1 | 1 | 1 |
| 18 fehlerhafte Antworten mit Zusatz | 7 | 13 | 7 | 7 |
| 18 korrekte Antworten mit Zusatz | 3 | 4 | 3 | 3 |
| 2 offene Antworten | 0 | 0 | 0 | 0 |

Die Satzteilfolge warnt auch bei korrekter Umstellung. Die Zählregel verwechselt eine positive Umschreibung wie „Er schweigt“ mit dem Verlust einer Verneinung. Der eng begrenzte Antwortvergleich erkennt einen einzelnen gezielten Kontrast, bringt auf den neuen Gruppen keinen Zusatznutzen. Keine der drei Regeln ist Teil des Studioablaufs. Die Versuche lassen sich unter `tests/studio-polarity-experiment.mjs` nachvollziehen. Es wurden weder Modellantworten noch Hörzeiten gemessen.

### Weitere Studio-Tests

```powershell
node --test "tests/studio-*.test.mjs"
node --test tests/studio-provenance.test.mjs
```

Die [Studio-Tests](STUDIO.md) prüfen die akustischen und sprachlichen Regeln, die gesonderte Redaktion, konkurrierende Fenster, Prozessabbruch, Wiederanlauf und die Bindung an die MED-Freigabe. Der Windows-Test lädt WPF ohne sichtbares Fenster. Er prüft die Oberfläche mit kontrollierten Antworten und zusätzlich einen lokalen Durchlauf mit CLI, SQLite, FFmpeg und YAMNet auf synthetischer Stille. Die bestätigte Modellherkunft und der Empfänger sind Testattrappen. Für die Belegbindung auch ohne Untertitelspur ist MED-1.2c.2 erforderlich. Kein Test erteilt eine reale Freigabe.

Die [Herkunftsprüfung](STUDIO.md#technische-herkunft-der-übersetzung) verwendet echte lokale Signaturen über synthetische Ollama- und llama.cpp-Nachrichten. Die Tests prüfen unter anderem Antworttausch trotz gleicher IDs, erfolgreiche Teilantworten, Geräuschzeilen, Überlappungen, alternative Ports, Modellwechsel, Bearbeitungen, konkurrierende Fenster, beschädigte Belege und erneutes Öffnen. Keine echte Modellantwort oder Bedeutungsbestätigung.

Der [separate Audioversuch mit Offline-Wiederholung](STUDIO-AUDIO.md) misst den ursprünglichen und neuen Entwurf auf denselben Erkennungsdaten. Ein reproduziertes negatives Qualitätsurteil hat Code 2. Die Studio-Tests benötigen keinen GPU-Auftrag. Die vollständige Suite enthält dagegen einen echten Vulkan-Test. Während einer anderweitig belegten GPU diesen ausdrücklich ausschließen.

```powershell
node --test --test-concurrency=2 "--test-skip-pattern=^real Vulkan audio" "tests/*.test.mjs"
```

Für den gemeinsamen Nachweis im separaten Media-Server-Projekt die geprüfte Studio-Kopie als `SMAIRYS_KLARA` eintragen. `node --test tests/studio.test.ts tests/recovery.test.ts` umfasst den echten lokalen HTTP-Empfänger. Auf ausgeführte Studio-Tests und übersprungene Fälle achten. `npm run studio:pilot -- --verify` prüft zusätzlich den Teststarter ohne sichtbares Fenster. Keine echte Übersetzung oder menschliche Freigabe.

## Schneller Einstieg

Für neue Vergleiche die [technische Szenenwertung v3](SCORING-V3.md) mit eingefrorener Referenz, Inventar und Laufdaten verwenden. Die Fensterprüfung weiter unten beschreibt den unveränderten v2-Rückweg. Die getrennte Vulkan-Diagnose braucht eine isolierte GPU-Zeit und simuliert bewusst die Übersetzung.

```powershell
node --test tests/quality.test.mjs
node --test tests/media-handoff.test.mjs
node --test "tests/*.test.mjs"
git diff --check
```

Werte **bestanden**, **fehlgeschlagen** und **übersprungen** getrennt aus. Reproduziere zunächst den einzelnen Fehler. Prüfe nach der Korrektur den gesamten Ablauf.

| Nachweis | Was er belegt | Grenze |
| --- | --- | --- |
| `doctor.test.mjs` | Modellprüfsumme, lokale Modelllisten, Fehler beim Dienststart, abgelehnte Remote-Modelle und Rückgabecodes | Simulierte Dienste und abgefangene Prozessstarts. Echte Werkzeuge separat mit der Startprüfung prüfen. |
| `quality.test.mjs` | Zeitversatz, wiederholte Zurufe, Sprachkonflikte, Übersetzungsschema und Integrität von Zwischenständen | Vorgegebene Erkennungsdaten |
| `translation.test.mjs` | Widersprüchliche Sprachhinweise, Abbruch einer blockierten Anfrage, lokale llama.cpp-Endpunkte und Zuordnung der IDs | Simulierte HTTP-Anfragen, keine semantische Prüfung |
| `auto.test.mjs` | Ordnersuche mit 1.001 Testdateien, Übergabe in 126 Gruppen, Sperren, Pause, Prozessabbruch und Fortsetzung | Der Lasttest simuliert die nachgelagerte Filmverarbeitung. Der Absturztest beendet den Koordinator während einer simulierten Modellabfrage. |
| `queue.test.mjs`, `safety.test.mjs` | UI-Start, geschützte Dateien, Änderungen während der Prüfung und Wiederherstellung | Isolierte Testordner. Der positive FFmpeg-Fall erfordert FFmpeg. |
| `monitor.test.mjs` | Titelsuche, Filter, Editor-Sprung über 24 Stunden, Bearbeitungskonflikte, schreibgeschützte Vorschau und Pause nach erneutem Öffnen | Windows-Formular mit synthetischen Filmaufträgen. Die Gestaltung bei verschiedenen Bildschirmgrößen separat prüfen. |
| `scenes.test.mjs` | Tonspurauswahl, neun Referenzklassen, Zeitgrenzen, Audit, Summen, Abbruch und Bereinigung | Simulierte Medienprogramme und Analyse. Echte Hörproben separat ausführen. |
| `pipeline.test.mjs` | Echte FFmpeg-Verarbeitung, Vulkan-Whisper, Ausfall und Wiederaufnahme mit gespeicherter Transkription | JFK-Sprachprobe mit simulierter Ollama-Antwort. Ohne lokale Komponenten wird der Test übersprungen. |
| `benchmark.test.mjs` | Auswertung von Messreihen | Kein Nachweis der Geschwindigkeit auf einer bestimmten GPU |
| `release.test.mjs` | Offline-Setup, Integrität, SRT-Fehler, Zeitmarken bis 48 Stunden | Synthetische Pakete. Für den Rundlauf mit FFmpeg muss die ausführbare Datei verfügbar sein. |

## Übergabe an den Media Server

[Acht Tests](../tests/media-handoff.test.mjs) mit eigener temporärer SQLite-Datenbank und künstlicher Redaktion. Die Netzantworten sind simuliert. Abbruch vor und nach dem Auftrags- sowie Quittungs-Commit geschieht in echten Kindprozessen. Die Wiederholungen prüfen unter anderem eine verlorene Antwort, veraltete Belege, falschen Text mit dazu passender Prüfsumme und einen zweiten fälligen Auftrag während einer Wartezeit.

Für den gemeinsamen Nachweis im separaten Serverprojekt `SMAIRYS_KLARA` im Testprozess auf diesen geprüften Arbeitsordner setzen und `node --test tests/publication.test.ts` mit FFmpeg und FFprobe ausführen. Die gemeinsame Prüfung muss tatsächlich laufen. Sie verbindet beide Module über lokales HTTP mit einer synthetischen Film- und Textfassung. Weder Sprachqualität noch Wiedergabe am Fernseher werden damit abgenommen.

## Echte Filmszenen und Übersetzung

Die [Ergebnisse des ersten Szenenvergleichs](SCENE-RESULTS.md) zeigen, weshalb zusätzliche Treffer allein für die Auswahl der Segmentierung nicht ausreichen. Verwende den [Bewertungsplan](EVALUATION.md), um die Referenz vor der Analyse festzuhalten und Fensterzählung, Dialogqualität und Lesbarkeit getrennt zu prüfen.

1. Wähle rechtmäßig verfügbare Szenenkopien in einem separaten Testordner. Notiere vor dem Lauf anonymisierte Szenen-ID, Tonspur, Zeitfenster, erwartete Sprache, Aussage und bekannte Negativstellen. Trenne Entwicklungsbeispiele von bisher ungenutzten Kontrollszenen.
2. Decke kurze Einwürfe, wiederholte Rufe, gemischte Sätze, leise Sprache, Eigennamen und eine Grenze zwischen zwei 20-Sekunden-Abschnitten ab. Nimm auch reine deutsche Dialoge, Musik und Stille auf. Einsprachiges Material allein misst keine Sprachwechsel in einer deutschen Synchronfassung.
3. Prüfe Modell und Werkzeuge wie im [Funktionstest](../README.md#kurzer-funktionstest). Verwende die echte lokale Ollama- oder llama.cpp-Instanz ohne Testadapter. Halte Backend, Modellkennung, Programmstand und Cache-Nutzung fest. Verwende für den ersten Lauf einen frischen Ergebnisordner.
4. Vergleiche jede markierte Stelle mit Transkript, Prüfliste und SRT. Trenne **im Entwurf**, **nur zur Prüfung**, **als deutsch verworfen** und **gar nicht erkannt**. Ordne mehrfach erkannte Rufe einzeln zu. Zähle zusätzliche falsche Vorschläge und Dubletten gesondert.
5. Prüfe die deutsche Bedeutung durch Gegenhören. Bewerte besonders Verneinungen, Zahlwörter, Eigennamen und falsche Sprecherzuordnung. Kennzeichne unverständliche Stellen als offen. Eine formal gültige SRT beweist keine korrekte Übersetzung.

Für den Vergleich zweier Versionen muss der Nenner gleich bleiben. Berichte die Anzahl echter Fremdsprachenstellen sowie den Anteil korrekt zugeordneter Stellen im Entwurf und zusätzlich den Anteil einschließlich Prüfliste. Bei null Referenzstellen sind diese Anteile undefiniert. Berichte dann die Zahl der Fehlalarme. Veröffentliche nur aggregierte Werte und anonymisierte Fehlerklassen.

### Referenzfenster auswerten

Speichere eine lokale JSON-Datei als `manifest.json` außerhalb des Git-Projekts. Das Beispiel nimmt eine Testkopie auf D: an. Passe den Pfad, den absoluten FFprobe-Streamindex und die Zeitmarken an deine eigene Szene an.

```json
[
  {
    "path": "D:/Test/Film.mkv",
    "stream": 1,
    "start": 15,
    "seconds": 30,
    "windows": [[0, 5, "german"], [6, 10, "foreign"]]
  }
]
```

`start` ist die Startsekunde im Film. Die Fenster beziehen sich auf den Anfang des Ausschnitts. Der erwartete fremdsprachige Dialog liegt im Beispiel also bei Filmsekunde 21 bis 25. Fenster müssen aufsteigend, überschneidungsfrei und vollständig innerhalb des Ausschnitts liegen. Das Skript weist Quellen auf E: und verknüpfte Eingaben ab.

| Referenz im Manifest | Erwartung im Test |
| --- | --- |
| `german` | Deutsche Rede, kein fremdsprachiger Vorschlag |
| `foreign` | Fremdsprachige Rede mit deutschem Vorschlag |
| `song` | Gesang, als Musik eingestuft |
| `instrumental` | Instrumentalmusik. Eine explizite Musikklassifikation und das Ausbleiben jeder Zeile getrennt zählen. |
| `speechOverMusic` | Fremdsprachige Rede über Musik mit deutschem Vorschlag |
| `silence` | Stille ohne Dialog |
| `noise` | Umgebungsgeräusch ohne Dialog, etwa Straße oder Raumton |
| `germanOverNoise` | Deutsche Rede über Geräuschen, kein fremdsprachiger Vorschlag |
| `foreignOverNoise` | Fremdsprachige Rede über Geräuschen mit deutschem Vorschlag |

Prüfe zuerst die gewählte Spur am Ton. `stream` ist der absolute FFprobe-Index, einschließlich davor liegender Video- und Untertitelstreams. Frage bei Mehrdeutigkeit gezielt nach der deutschen Hauptspur. Der Szenentest extrahiert genau den angegebenen Stream und mischt ihn auf 16 kHz mono. Er prüft weder die automatische Vorauswahl noch die ursprünglichen Einzelkanäle.

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json"
```

Der Lauf extrahiert die Tonspur und verarbeitet sie mit Whisper und dem eingestellten lokalen Übersetzungsmodell in einer eigenen Projektkopie unter `runs/scenes/test-*/`. Der Pfad zu `metrics.json` erscheint im Terminal. Die Datei enthält nach jeder Szene die bisherigen Gesamtwerte, das verwendete Backend und die Zuordnung der Fenster. `scenes[].folder` verweist relativ zum jeweiligen Testordner auf vorhandene Prüfdateien. Es findet keine Freigabe statt. Behandle den gesamten Testordner als privat. Auch nach der Bereinigung temporärer Medien- und Modellkopien können dort Transkripte, Entwürfe und Protokolle liegen.

| Ergebnis | Bedeutung |
| --- | --- |
| `hit` | Im fremdsprachigen Referenzfenster gibt es einen zeitlich passenden fremdsprachigen Vorschlag mit deutschem Text. |
| `falseAlarm` | Ein solcher Vorschlag liegt in einem Fenster ohne erwarteten Untertitel, auch bei Stille, Geräusch oder deutscher Rede über Lärm. |
| `review` | Mindestens eine passende Zeile erfordert eine Prüfung und kein vorrangiges Ergebnis liegt vor. |
| `miss` | Mindestens eine Zeile im fremdsprachigen Fenster wurde als deutsch eingestuft und kein vorrangiges Ergebnis liegt vor. |
| `correctGerman` | Im deutschen Fenster wurden alle passenden Zeilen als deutsch eingestuft. |
| `correctMusic` | Die passende Zeile wurde im Fenster für Gesang oder Instrumentalmusik als Musik eingestuft. |
| `dialogAsMusic` | Eine Zeile im Sprachfenster wurde als Musik eingestuft. |
| `musicAsGerman` | Eine Zeile im Musikfenster wurde als deutsche Rede eingestuft. |
| `correctSilence`, `correctNoise` | Eine explizite Markierung `silence` bzw. `noise` stimmt mit der Referenz überein. |
| `nonSpeechAsGerman` | In Stille oder Geräusch wurde deutsche Rede erkannt. Dabei entstand kein direkter Untertitel. |
| `dialogAsNonSpeech` | Im Sprachfenster wurde eine Zeile als Stille oder Geräusch markiert. |
| `wrongSound` | Stille, Geräusch oder Musik wurden untereinander verwechselt. |
| `noSpeech` | Keine zeitlich passende Zeile. Bei erwartetem Dialog als Auslassung untersuchen. Bei Geräusch und Stille fehlt ein positiver Klassenbeleg. |
| `errors` | Anzahl technischer Fehler bei Szenen oder im Lauf. Betroffene Szenen gesondert nachprüfen. |

Die Auswertung erfolgt pro Fenster. Seit der Erweiterung um Musik müssen sich Zeile und Referenzfenster mindestens 100 Millisekunden und mindestens um die Hälfte des kürzeren Intervalls überdecken. Ein kürzeres Fenster kann damit keinen Treffer erzielen. Die ursprüngliche Messreihe verlangte nur die relative Zeitüberdeckung.

Bei Mischfällen gilt die Reihenfolge `falseAlarm`, `dialogAsMusic`, `dialogAsNonSpeech`, `musicAsGerman`, `nonSpeechAsGerman`, `wrongSound`, `miss`, `review`, dann passende Entscheidungen. Vergleiche alle Einzelzeilen in `cueResults`. Ein Fenster zählt einmal, selbst wenn es mehrere Fehler enthält. `pendingRows` erfasst offene Zeilen auch außerhalb der Fenster. `auditHolds` erfasst negative Modellurteile unabhängig von Status und Lesewarnungen. Der Worker setzt solche Zeilen über `applyAudit` bereits auf `unclear`. Die isolierte Sperre schützt auch bei widersprüchlichen Prüfdaten.

Die aktuelle Analyse erzeugt keine eigenen Zeilenstatus `noise` oder `silence`. Die Auswertung unterstützt sie als explizite Prüfdaten und testet sie synthetisch. Der Sprachcode `zxx` und Hinweise wie „[Lärm]“ bleiben bei `unclear` zur Prüfung offen. Weder ein leerer Entwurf noch ein fehlender Sprachhinweis von YAMNet bestätigt die Geräuschklasse.

Bei laufendem lokalem Modell prüft `node tools/qa-challenge.mjs` zehn synthetische Übersetzungen in zwei Reihenfolgen. Es gelten dieselben Backend-Variablen wie beim Worker. Pro Reihenfolge erwartet der Test fünf Sperren und fünf akzeptierte Kontrollzeilen. Exitcode 2 bedeutet eine Abweichung. Das ist ein Texttest ohne Whisper und ohne Filmzugriff.

### Strenge Prüfung für Regressionstests

```powershell
node tools/scene-test.mjs "D:/Test/manifest.json" --strict
```

| Exitcode | Aussage |
| --- | --- |
| 0 | Regulär lief der Test ohne technischen Fehler. Mit `--strict` bestand zusätzlich die automatische Prüfung. |
| 1 | Aufruf oder Verarbeitung fehlgeschlagen. Prüfe den Fehler, bevor du die Fälle fachlich bewertest. |
| 2 | Nur mit `--strict`. Abweichung, Mehrfachzuordnung, Vorschlag außerhalb aller Fenster, Lesewarnung, offene Zeile oder negatives Prüfurteil. |

`audioModelDigest` kennzeichnet die Gewichte der [Musikerkennung](MUSIC.md). Ein leerer Wert bedeutet einen Lauf ohne akustische Musikprüfung. `readingWarnings` enthält pro Szene die Zeilen-IDs und im Gesamtergebnis deren Anzahl. Sie zählen getrennt von `review`, weil auch echte Treffer für die verfügbare Zeit zu lang sein können. Ein technisch gültiges SRT beweist weder korrekte Übersetzung noch Lesbarkeit.

Die strenge Prüfung akzeptiert bei Fenstern und zugeordneten Zeilen nur `hit`, `correctGerman`, `correctMusic`, `correctNoise` und `correctSilence`. Auch leere Negativfenster lösen eine Nachprüfung aus. Technische Fehler haben in beiden Modi Vorrang. Der Exitcode ersetzt keine sprachliche Freigabe.

### Vergleich zweier Messberichte

Neuere Berichte enthalten zusätzlich die folgenden Felder. Bei älteren Läufen sind fehlende Werte unbekannt.

| Feld | Verwendung |
| --- | --- |
| `workerDigest` | SHA-256 der verwendeten `subtitle-queue.mjs`. Bei einem reinen Vergleich der Gruppengröße sollte der Wert gleich bleiben. |
| `batchSize` | Eingestellte Zahl der Audioabschnitte pro Whisper-Aufruf. Die letzte Gruppe kann kleiner sein. |
| `scoringVersion`, `byReference` | Ab Wertung 2 die Fenster je Referenzklasse und Ergebnis. `failed` zählt betroffene Fenster einer fehlgeschlagenen Szene, `totals.errors` technische Fehler je Szene oder Lauf. Fehlende Ergebnisse einer ausgewerteten Klasse zählen null. |
| `scenes[].reviewDigest` | SHA-256 über Zeitgrenzen, Original, Sprachhinweise, Einstufung, deutschen Text und Prüfgrund aller Zeilen. Laufpfade und Gruppen-IDs gehen nicht ein. |
| `scenes[].lines` | Anzahl aller Zeilen der Prüfliste, einschließlich deutscher und unklarer Zeilen. |
| `scenes[].outsideWindowDrafts` | Vorschläge ohne Zuordnung zu einem Referenzfenster. Jeden einzeln gegenhören. Auch ein echter, bisher unmarkierter Dialog kann darunter sein. |
| `scenes[].outsideWindowRows` | Nicht zugeordnete Zeilen aller Klassen mit ID, Einstufung und Zeitangaben. |
| `scenes[].multiWindowRows` | Zeilen, die mehreren Referenzfenstern zugeordnet wurden. Die Fensternummern beginnen bei 1. |
| `scenes[].partialWindowRows` | Zugeordnete Zeilen mit Zeit außerhalb aller Referenzfenster, einschließlich Lücken. `outsideMs` ist der gesamte Überhang in Millisekunden. Er dient der manuellen Zeitkontrolle und ändert allein den Exitcode nicht. |
| `scenes[].windows[].cueResults` | Einstufung, Ergebnis und Fensternummern je zugeordneter Zeile. Damit werden gemischte Ergebnisse sichtbar. |

Ein gleicher `reviewDigest` bestätigt nur die oben aufgeführten Zeilenfelder. Das Audit-Urteil gehört aus Gründen der Vergleichbarkeit mit älteren Berichten nicht dazu. Prüfe `auditHolds`, die einzelnen Urteile in der lokalen Prüfliste `review.json` und die Rückgabecodes zusätzlich. Eine identische Fehlübersetzung kann in beiden Läufen vorkommen. Für Aussagen über Qualität und Durchsatz außerdem Eingangston, Tonspur, Modellversion, Backend und Zeitfenster konstant halten.

## Durchsatz messen

```powershell
./Benchmark.ps1 -BatchSize 1,4,8,16 -Rounds 3
```

Die 11-Sekunden-JFK-Probe misst die Whisper-Verarbeitung. Vergleiche die Medianwerte ausschließlich für Größen, bei denen alle Abschriften der Referenz entsprechen. Eine schnelle JFK-Konfiguration muss sich in den Filmszenen erneut bewähren. Die Empfehlung stellt keine Einstellung automatisch um.

| Auswertung | Aufruf aus PowerShell |
| --- | --- |
| Gespeicherte Messreihe | `./Benchmark.ps1 -ResultsCsv '<Pfad zur results.csv>'` |
| Vorhandene Filmgruppen | `./Benchmark.ps1 -FilmFolder '<Pfad zu runs/queue/ID>'` |

Die Filmgruppenmessung verwendet Kernzeit ohne Randkontext und trennt FFmpeg-Vorbereitung von Whisper-Inferenz. Wiederholte Arbeit an denselben Abschnitten zählt erneut. Alte, unterbrochene und fehlerhafte Gruppen getrennt berichten. Für den Gesamtdurchsatz zusätzlich die reale Zeit bis zum vollständigen Entwurf einschließlich Übersetzung messen. Vergleichsläufe mit und ohne Cache separat ausweisen.

## Manuelle Freigabe und Wiederanlauf

- Vorschau starten, Anzahl und Pfad prüfen, Analyse anhalten und Fenster neu öffnen. Die Vorschau darf den letzten Lauf nicht verdrängen. Fortsetzen darf gültige Abschnitte wiederverwenden.
- Bei einem Testfilm mit defekter Tonspur muss der Fehler sichtbar bleiben. Der nächste gültige Film muss einen eigenen, zum Film gehörenden Entwurf erhalten.
- Bearbeiteten Entwurf speichern, Film wechseln und zurückkehren. Prüfe, dass Korrekturen erhalten sind und bis zur Freigabe keine neue SRT im Filmordner liegt.
- Freigabe nur im temporären Testordner prüfen. Vorhandene, zwischenzeitlich geänderte und mehrdeutige Zieldateien müssen geschützt bleiben. Prüfe die fertige Spur zusätzlich im Zielplayer.
