# Musik und gesprochener Dialog

Die lokale Audioanalyse ergänzt Whisper um einen zweiten Hinweis. Sie soll verhindern, dass Liedtexte als deutsche Dialoguntertitel im Film erscheinen. Gesang und Instrumentalmusik werden gemeinsam als „Musik / Gesang“ angezeigt. Der Filter unterscheidet diese beiden Formen im Ergebnis nicht weiter.

## Einrichten

Öffne PowerShell 7 im entpackten Projektordner. Führe diese Befehle einmal pro Projektkopie aus, bevor du den Monitor startest.

```powershell
npm.cmd ci --prefix tools/music --ignore-scripts --no-audit --no-fund
node tools/music/install.mjs
node tools/music/install.mjs --verify
```

Die ersten beiden Schritte benötigen Netz für die Pakete und die Gewichte. Die Prüfung funktioniert offline. Das Skript kontrolliert die SHA-256-Prüfsumme und führt einen kurzen Test mit Stille aus. Es ersetzt keine vorhandenen Gewichte. Verwendet werden [YAMNet als ONNX-Modell](https://huggingface.co/zeropointnine/yamnet-onnx/tree/ac2ca3bd45d12ec1f19f1144205ea529b4e9dedf) und ONNX Runtime für Node auf der CPU. Die Filmanalyse verarbeitet den Ton lokal.

Ohne `tools/music/yamnet.onnx` bleibt die Erkennung über Textmarkierungen aktiv. Diese Variante erkennt unmarkierte Liedtexte weniger zuverlässig. Fehlerhafte Gewichte oder fehlende Bibliotheken bei vorhandenem Modell führen zu einer Fehlermeldung. Die beiden Varianten haben getrennte Zwischenspeicher.

## Prüfen

1. Öffne den Film in der Prüfansicht und filtere nach „Musik / Gesang“. Diese Stellen fehlen absichtlich im SRT-Entwurf.
2. Höre insbesondere Rufe, Radioansagen und Sprecher vor lauter Musik gegen. Die Markierung kann eine einzelne Stimme übersehen. Nötigen Dialog im bearbeitbaren Entwurf mit passenden Zeitmarken ergänzen.
3. Vergleiche bei „Unklar“ den Abschnitt mit dem Originalton. Bei widersprüchlicher Kurzprüfung können mehrere alternative Zeilen dieselbe Zeitspanne belegen.
4. Prüfe Lesedauer, Namen und Aussage vor der manuellen Freigabe. Ein Treffer im Szenentest besagt nur, dass ein zeitlich passender Vorschlag vorhanden ist.

## Technischer Hintergrund

Der Worker verarbeitet die vorhandenen 16-kHz-Monoabschnitte. Pro Zeitfenster von 960 ms mit 480 ms Abstand wertet er die AudioSet-Klassen Sprache (0) und Musik (132) aus. Ein deutlicher Musikanteil ohne hinreichenden Sprachhinweis führt zum Status `music`. Unsichere Mischungen werden zur Prüfung markiert. Bei langen, textarmen Abschnitten mit viel Spracherkennung prüft Whisper zusätzlich drei Viersekundenfenster. Solche Gegenvorschläge bleiben außerhalb des Entwurfs. Die Schwellwerte sind Heuristiken. Falsch positive und falsch negative Fälle bleiben möglich.

Bei mindestens drei Sekunden unbeschriftetem Ton vor, zwischen oder nach gesprochenen Zeilen prüft der Worker auch die Lücke. Ein deutlicher Sprachhinweis schließt die automatische Musikmarkierung aus. Bei Musik an beiden Rändern dürfen kurze Effekte in der Mitte liegen. Die Lückenprüfung verschiebt bestehende Dialogzeiten nicht. Ein Choreinsatz und der folgende Dialog können so getrennt erscheinen.

Siehe auch [Testmethodik](EVALUATION.md) und [Messergebnisse](SCENE-RESULTS.md).
