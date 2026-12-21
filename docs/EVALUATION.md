# Bewertung von Sprachwechseln und Übersetzungen

[Ergebnisse der ersten Messreihe](SCENE-RESULTS.md) · [Technische Durchführung](TESTING.md#referenzfenster-auswerten) · [Übergabe](HANDOFF.md)

Die zentrale Frage lautet, ob beim Ansehen einer deutschen Tonspur genau die benötigten Dialoge verständlich eingeblendet werden. Dafür sind drei Beobachtungen nötig. Hat die Anwendung die Stelle erkannt? Steht ein passender deutscher Text im Entwurf? Kann man ihn zur richtigen Zeit lesen?

## Referenz vor dem Test festlegen

1. Wähle einen zusammenhängenden Ausschnitt und die tatsächlich zu bewertende Tonspur. Vergib eine anonyme Kennung. Vermerke, ob mehrere Aufträge dieselbe Szene oder teilweise denselben Ton enthalten.
2. Halte die Herkunft der Referenz fest. Direkt nach Ton und vor Sichtung der Programmausgabe markierte Dialoge bilden eine unabhängige Hörreferenz. Vorhandene Untertitel können kürzen, umformulieren oder andere Schnittfassungen abbilden. Markiere sie als Vergleichsquelle und überprüfe die zeitliche Übereinstimmung. Eine Auswahl nach vorhandenen Whisper-Zeilen eignet sich zur Fehlersuche und für Wiederholungstests.
3. Notiere für jede Äußerung Zeit, erwartete Sprache, Kernaussage und erforderliche Untertitelung. Bei einem gemischten Satz markiere den fremdsprachigen Teil. Kennzeichne unverständliche oder nicht sicher übersetzbare Stellen als offen. Ein unklarer Referenzfall ist kein gesicherter Treffer oder Fehler.
4. Halte deutsche Passagen, Musik, Geräusche und Stille separat fest. Das [Szenenmanifest](TESTING.md#referenzfenster-auswerten) unterscheidet deutsche und fremdsprachige Rede, Gesang, Instrumentalmusik und fremdsprachige Rede über Musik. Dokumentiere Stille und Geräusche zusätzlich, da das Manifest dafür keine eigene Referenzklasse bietet.
5. Friere die Referenz vor dem Vergleich ein. Sobald eine Szene zur Fehlerkorrektur genutzt wurde, führe sie als Entwicklungsbeispiel weiter. Nutze für eine unabhängige Kontrolle zusätzlich bisher ungesehene Szenen.

## Was gezählt wird

| Ebene | Auswertung | Typischer Fehlschluss |
| --- | --- | --- |
| Zeitfenster | Anzahl nach erwarteter Sprache und Ergebnis. Melde auch die markierte Dauer im Verhältnis zur Laufzeit. | Ein Treffer im Fenster kann nur einen Teil des Dialogs abdecken. |
| Äußerung | Vergleiche den gehörten Dialog mit Transkript, Prüfliste und vollständigem Entwurf. Ordne Wiederholungen einzeln zu. | Mehrere Zeilen können zu einem Satz gehören. Eine Zeile kann mehrere Fenster berühren. |
| Vorschlag | Prüfe jeden direkten Vorschlag auch außerhalb markierter Fenster. Trenne erwünschten Dialog, Dubletten, falsche Sprache, Geräusche und ungeklärte Fälle. | Ein nicht zugeordnetes Ergebnis ist nicht automatisch falsch. |
| Übersetzung | Prüfe Kernaussage, Namen, Titel, Verneinung, Zahlen und Anrede am Original. | Eine abweichende Wortwahl kann sinngemäß richtig sein. |
| Darstellung | Prüfe Anfang, Ende, Lesedauer, Zeilenumbruch und Überschneidungen im Zielplayer. | Eine formal lesbare SRT kann im Bild zu früh verschwinden. |

Das Fensterergebnis kann zusätzliche Befunde verdecken. Ein direkter Treffer überstimmt beispielsweise einen zweiten unklaren Eintrag im selben Fenster. Beurteile für die Satzwertung deshalb alle enthaltenen Zeilen in `cueResults`. Ordne dasselbe Satzfragment nur einmal als Beleg zu. Wenn eine Zeile mehrere selbstständige Aussagen enthält, dokumentiere die Zuordnung zu jeder Aussage.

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
