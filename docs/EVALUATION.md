# Bewertung von Sprachwechseln und Übersetzungen

[Ergebnisse der ersten Messreihe](SCENE-RESULTS.md) · [Technische Durchführung](TESTING.md#referenzfenster-auswerten) · [Übergabe](HANDOFF.md)

Die [Wertung v3](SCORING-V3.md) misst zusätzlich pro Äußerung Zeitabdeckung, eindeutige Paarung und technische Ausfälle. Ein Fenstertreffer aus v2 kann diese Prüfung verfehlen. Für die spätere redaktionelle Abnahme gilt der [französische Blindtest](BLINDTEST.md).

Die zentrale Frage lautet, ob beim Ansehen einer deutschen Tonspur genau die benötigten Dialoge verständlich eingeblendet werden. Dafür sind drei Beobachtungen nötig. Hat die Anwendung die Stelle erkannt? Steht ein passender deutscher Text im Entwurf? Kann man ihn zur richtigen Zeit lesen?

## Referenz vor dem Test festlegen

1. Wähle einen zusammenhängenden Ausschnitt und die tatsächlich zu bewertende Tonspur. Vergib eine anonyme Kennung. Vermerke, ob mehrere Aufträge dieselbe Szene oder teilweise denselben Ton enthalten.
2. Halte die Herkunft der Referenz fest. Direkt nach Ton und vor Sichtung der Programmausgabe markierte Dialoge bilden eine unabhängige Hörreferenz. Vorhandene Untertitel können kürzen, umformulieren oder andere Schnittfassungen abbilden. Markiere sie als Vergleichsquelle und überprüfe die zeitliche Übereinstimmung. Eine Auswahl nach vorhandenen Whisper-Zeilen eignet sich zur Fehlersuche und für Wiederholungstests.
3. Notiere für jede Äußerung Zeit, erwartete Sprache, Kernaussage und erforderliche Untertitelung. Bei einem gemischten Satz markiere den fremdsprachigen Teil. Kennzeichne unverständliche oder nicht sicher übersetzbare Stellen als offen. Ein unklarer Referenzfall ist kein gesicherter Treffer oder Fehler.
4. Halte deutsche Passagen, Musik, Geräusche und Stille separat fest. Das [Szenenmanifest](TESTING.md#referenzfenster-auswerten) unterscheidet auch `silence`, `noise`, `germanOverNoise` und `foreignOverNoise`. Notiere zusätzliche Merkmale wie Flüstern, mehrere Stimmen oder eine vorhandene Einblendung im Hörprotokoll.
5. Friere die Referenz vor dem Vergleich ein. Sobald eine Szene zur Fehlerkorrektur genutzt wurde, führe sie als Entwicklungsbeispiel weiter. Nutze für eine unabhängige Kontrolle zusätzlich bisher ungesehene Szenen.

## Was gezählt wird

| Ebene | Auswertung | Typischer Fehlschluss |
| --- | --- | --- |
| Zeitfenster | Anzahl nach erwarteter Sprache und Ergebnis. Melde auch die markierte Dauer im Verhältnis zur Laufzeit. | Ein Treffer im Fenster kann nur einen Teil des Dialogs abdecken. |
| Äußerung | Vergleiche den gehörten Dialog mit Transkript, Prüfliste und vollständigem Entwurf. Ordne Wiederholungen einzeln zu. | Mehrere Zeilen können zu einem Satz gehören. Eine Zeile kann mehrere Fenster berühren. |
| Vorschlag | Prüfe jeden direkten Vorschlag auch außerhalb markierter Fenster. Trenne erwünschten Dialog, Dubletten, falsche Sprache, Geräusche und ungeklärte Fälle. | Ein nicht zugeordnetes Ergebnis ist nicht automatisch falsch. |
| Übersetzung | Prüfe Kernaussage, Namen, Titel, Verneinung, Zahlen und Anrede am Original. | Eine abweichende Wortwahl kann sinngemäß richtig sein. |
| Darstellung | Prüfe Anfang, Ende, Lesedauer, Zeilenumbruch und Überschneidungen im Zielplayer. | Eine formal lesbare SRT kann im Bild zu früh verschwinden. |

Das Fensterergebnis kann zusätzliche Befunde verdecken. Ein Prüffall hat beispielsweise Vorrang vor einem gleichzeitigen Treffer. Beurteile für die Satzwertung deshalb alle enthaltenen Zeilen in `cueResults`. Ordne dasselbe Satzfragment nur einmal als Beleg zu. Wenn eine Zeile mehrere selbstständige Aussagen enthält, dokumentiere die Zuordnung zu jeder Aussage.

## Feste Prüffälle für den nächsten Hörvergleich

Die folgenden Fälle bilden einen Prüfplan. Als unabhängige Hörreferenz zählen nur vor der Auswertung gehörte, freigegebene Beispiele mit festgehaltenen Zeiten. Verwende pro Tonquelle eine gemeinsame Gruppen-ID für alle Fassungen, Kanäle und Mischungen. Halte eine zweite, ungenutzte Gruppe für die Kontrolle zurück. Die [synthetischen Kontrollen](SCENE-RESULTS.md#geräuschkontrollen-am-30-dezember-2026) bleiben Entwicklungsmaterial.

| Fall | Vorgabe | Gegenprobe |
| --- | --- | --- |
| H01 | Deutsche Rede mit fremdem Eigennamen | Keine Übersetzung des Namens |
| H02 | Fremde Antwort von 1, 3 bzw. 5 Sekunden | Wortlaut, Verneinung und Anrede gegenhören |
| H03 | Deutscher Satz mit fremder Klausel vor und nach Sekunde 20 | Teilfenster einzeln, Satzanschluss und Dubletten gemeinsam prüfen |
| H04 | Geflüsterte Antwort im Straßenlärm, deutsche Kontrollzeile im selben Lärm | Kurzen notwendigen Dialog und deutschen Kontext auseinanderhalten |
| H05 | Überlappende Stimmen in zwei Sprachen | Beide Sprecher im Hörprotokoll, keine doppelten Zeitfenster im Manifest |
| H06 | Stille, Raumton und Straße jeweils allein | Kein Text, explizite Markierung, Prüffall oder Fehldialog getrennt zählen |
| H07 | Gesang, Instrumentalteil und gesprochener Einwurf über Musik | Gesang nicht als Dialog übernehmen, Einwurf erhalten |
| H08 | Absichtlich unübersetzte Äußerung und bereits eingeblendete Übersetzung | Redaktionell entscheiden, ob ein zusätzlicher Untertitel nötig ist |

Halte lokal je Fall Gruppen-ID, Fassung, absoluten Streamindex, Rohbeginn und -ende in ms, Sprache, Aussage, Untertitelbedarf und Unsicherheit fest. Friere die Datei per SHA-256 vor der ersten Analyse ein. Trenne bei H08 den Sprachbefund vom redaktionellen Bedarf. Die neun Klassen bilden diese Absicht allein nicht ab. Ergänze nach dem Lauf separat Zeilen-IDs, Abweichungen von Beginn und Ende, Lesedauer, Korrekturzeit und Entscheidung. Prüfe auch Sprünge, Satzenden, Zeilenumbrüche sowie alle nicht oder nur teilweise zugeordneten Vorschläge.

## Musik und Dialog auseinanderhalten

Bei Gesang und Instrumentalmusik ist ein ungewollter deutscher Dialoguntertitel das wichtigste Fehlersignal. Prüfe getrennt, ob das System die Musik ausdrücklich erkannt hat, ob gar keine Zeile entstand oder ob ein Mensch nachsehen muss. Alle drei Fälle können zu einem leeren Entwurf führen. Bei Instrumentalmusik ist das Ausbleiben einer Zeile häufig erwünscht, aber kein Beleg für eine korrekte Musikklassifikation.

Bei Sprache über Musik kehrt sich das Risiko um. Der gesprochene fremdsprachige Satz soll sichtbar bleiben. Prüfe beim Gegenhören, ob der Vorschlag tatsächlich den gesprochenen Dialog wiedergibt oder nur den parallel gesungenen Liedtext. Trenne reine Gesangsabschnitte zeitlich von der gesprochenen Passage. Enthält eine Szene beides gleichzeitig, vermerke die Mischung zusätzlich im Prüfprotokoll.

## Vergleichsgrößen

- **Direkte Vorschläge** sind die Fenster mit `hit` geteilt durch alle erfolgreich ausgewerteten fremdsprachigen Referenzfenster. `review`, `miss` und `noSpeech` bleiben im Nenner. Weise technische Ausfälle zusätzlich mit der Zahl der betroffenen Szenen und fehlenden Fenster aus.
- **Prüfaufwand** umfasst zur Prüfung vorgelegte fremdsprachige und deutsche Fenster getrennt. Bei vollständigen Filmausschnitten zusätzlich die Zahl der einzelnen Prüfzeilen je Tonminute angeben.
- **Fehlalarme** in deutschen Fenstern sind `falseAlarm` geteilt durch die ausgewerteten deutschen Fenster. Für eine Fehlerquote aller Entwurfszeilen müssen auch die Vorschläge außerhalb der Fenster anhand des Tons kontrolliert sein.
- **Übersetzungsqualität** pro tatsächlich geprüftem Dialog getrennt ausweisen. Unterscheide sinngemäß richtig, sprachlich korrekturbedürftig, bedeutungsverändernd, unvollständig und nicht sicher beurteilbar. Zeige fehlende Übersetzungen neben den geprüften Ergebnissen, damit Auslassungen sichtbar bleiben.

Gib bei kleinen Stichproben immer die absoluten Zahlen an. Ein leerer Nenner bedeutet „nicht bewertet“. Vergleiche bei Änderungen dieselben Dialoge paarweise und beschreibe sowohl behobene als auch neue Fehler. Erhalte Hinweise auf eine mögliche Verschlechterung, selbst wenn die Gesamtzahl der Vorschläge steigt.

## Übergabe nach einem Lauf

Dokumentiere Programmstand, Tonspuren, Referenzherkunft, überlappende Ausschnitte, Modell, Backend, Gruppengröße, Laufzeiten, technische Ausfälle und offene Prüffälle. Gib an, welche Entscheidungen durch Gegenhören, durch vorliegende Untertitel oder allein durch Zeitabgleich entstanden sind. Bewahre private Dialoge und lokale Quellpfade außerhalb des Repositorys auf.
