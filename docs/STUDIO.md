# Smairys Whisper Studio für Windows

Die lokale Entwicklungsfassung prüft bereits abgeschlossene Analysen. Sie enthält einen zweiten Entwurf, eine getrennte Redaktion und eine Schnittstelle zum freigegebenen MED-Versand. Der [bisherige Monitor](../WORKFLOW.md) bleibt für Bibliotheksauswahl, Erstanalyse und den bisherigen Arbeitsablauf verfügbar. Die Messung spricht derzeit gegen eine allgemeine Umstellung. Siehe [Audiokontrollen](STUDIO-AUDIO.md).

## Den Versand mit dem Media Server ausprobieren

Im **separaten Serverprojekt** öffnet `npm run studio:pilot` ein gekennzeichnetes Testfenster für eine einzelne künstliche Szene. Der Starter ruft `Show-WhisperStudio -Pilot` auf. Dieser Modus erlaubt ausschließlich den temporären CLI-Kanal, verbietet weitere Importe und übermittelt vor der Zustellung die bestätigte Auftragsversion an den Host. Er bindet das Ziel und verwaltet alle Rechte. Nach dem Schließen des Fensters zeigt das Terminal die tatsächlich abgerufene Spur und bietet einen optionalen Rückwechsel an. Beim Beenden werden die Testdaten verworfen. Die folgenden Schritte beschreiben den normalen, getrennten Studio-Start.

## Einen Auftrag prüfen

1. In der isolierten Windows-Kopie `Whisper-Studio.cmd` starten. Benötigt werden PowerShell 7 mit WPF und OpenFolderDialog, Node 24, FFmpeg und die vorhandene lokale YAMNet-Installation. Das Studio installiert nichts und startet keinen Übersetzungsdienst.
2. **Analyse öffnen** wählt einen abgeschlossenen und vertrauenswürdigen Workerordner mit `completion.json`. Die vermerkte Quelle muss lokal und unverändert vorhanden sein. Das Studio kontrolliert die zugehörigen Dateihashes, die ausgewählte Tonspur und den Inhalt der Quelle. Der Auftrag bleibt unter `runs/studio/` privat gespeichert. Zeilen, Texte und lokale Zustandsdaten sind vertraulich. Bei gleichnamigen Fassungen Tonindex und Auftragskennung vergleichen.
3. **Analyse starten** untersucht das Tonsignal im gewählten Stream und prüft Sprachhinweise der vorhandenen Zeilen. Der Fortschrittsbalken zählt tatsächlich erledigte Einzelentscheidungen. Die Tonprüfung zeigt ihre Phase ohne geschätzte Prozentzahl.
4. **Auffällige Stellen** zeigt zuerst offene Konflikte, Musikhinweise und vorgeschlagene Zeitverschiebungen. Der nächste Filter führt durch die übrigen offenen Zeilen. **Alle Stellen** zeigt auch bisher ausgelassene Zeilen. **Ursprünglicher Zeitraum** bezeichnet die Zeiten der Erkennung, auch bei Musik und Geräuschen. Die Anzeigewerte sind separat bearbeitbar. Zum Gegenhören einen getrennten lokalen Player verwenden.
5. Text und Zeiten korrigieren. Die Aufnahme oder Auslassung je Stelle ausdrücklich bestätigen. Pro Untertitel sind höchstens zwei Zeilen mit je 42 Zeichen möglich. Der letzte bestätigte Bearbeitungsstand bleibt beim Wechsel erhalten. Bei einem Konflikt die lokale Eingabe vor dem Neuladen markieren und bei Bedarf kopieren.
6. Erst nach allen Pflichtentscheidungen und einem gesonderten Nachweis der lokalen Modellantwort kann die endgültige Fassung bestätigt werden. Der Dialog zeigt die aufzunehmenden Zeilen in Zeitfolge. Bei leerem Entwurf ist **Keine Spur erforderlich** eine eigene bewusste Entscheidung. Die Bestätigung ist nie voreingestellt. Ein Modellname, ein positives Audit oder ein technisch passender Zeitpunkt belegen keine richtige Übersetzung.
7. **Freigabe erteilt** dokumentiert die Redaktion. Der vertrauenswürdige Host muss vor dem Versand dieselbe Entscheidung an den konkreten MED-Auftrag binden. **Zuletzt bestätigt** bezeichnet eine frühere erfolgreich zurückgelesene Fassung. Der aktuelle Stand beim Empfänger kann davon abweichen.

Die Oberfläche unterstützt Tastaturfokus und eine kurze Überblendung bei Phasenwechseln. Die Systemeinstellung für reduzierte Bewegung und der lokale Schalter unterdrücken sie. Rückweg durch Schließen des Studios und Öffnen von `Whisper-Monitor.cmd`. Die Originalredaktion und der bisherige Entwurf werden nicht überschrieben. Ein im Versand befindlicher Vorgang kann durch Schließen des Fensters nicht zurückgerufen werden.

## Unterbrechungen und Nachweise

| Beobachtung | Verhalten |
| --- | --- |
| Pause | Widerruft das Schreibrecht der laufenden Analyse. Der aktuelle lokale Verarbeitungsschritt kann noch auslaufen. Fortsetzen startet die zweite Tonprüfung erneut. Die abgeschlossene Erstanalyse bleibt erhalten. |
| Prozessabsturz | Eine pro Auftrag exklusiv gesperrte SQLite-Datei wird vom Betriebssystem freigegeben. Hat eine als aktiv gespeicherte Analyse keinen Eigentümer mehr, erscheint sie als pausiert. Keine Zuordnung nur nach Prozessnummer. |
| Abbruch oder Quelle vorübergehend offline | Denselben Analyseordner ausdrücklich erneut öffnen. Identische Quelle und identischer Abschluss stellen den letzten sicheren Stand wieder her. Eine andere Fassung erhält keine alten Rechte. |
| Verspätete Antwort oder zweites Fenster | Jeder schreibende Befehl nennt ID und Version. Die Transaktion prüft den Vorgänger und erhöht die Version. Eine alte Analyse, Korrektur oder Freigabe darf nicht über einen neueren Stand schreiben. |
| Prüfvermerk oder Datenbank beschädigt | Die Anwendung verweigert widersprüchliche Daten. Bei fehlender Datenbank in einem bestehenden Studioordner keine neue Datei darüber anlegen. Den vollständigen gesicherten Stand untersuchen. |
| Abbruch vor dem Redaktionscommit | Eine separat angelegte Fassung ohne zugehörigen Datenbankeintrag ist keine Freigabe. Die Originaldaten bleiben unangetastet. |
| Unklare Zustellung | Die Versanddatenbank behält Vorgangs-ID und signierte Nutzlast. Bei verlorener Antwort zuerst den früheren Beleg prüfen. Eine abweichende, überholte oder fehlende Bestätigung bleibt offen. |

## Privater Integrationsvertrag

`openStudio(base)` aus `tools/studio-state.mjs` erhält einen absoluten, bei Erstanlage noch nicht vorhandenen Studioordner unter einem bestehenden privaten Verzeichnis. Die Anwendung öffnet lokale SQLite-Dateien mit synchronen Commits. Die Datenbank enthält die aktuelle Fassung und eine Historie von Zustandswechseln mit Prüfsummen. Eine lokale Prüfsumme schützt nicht vor einem Angreifer mit Schreibrechten auf alle Belege. Nach Abschluss `close()` aufrufen. Der Host verwaltet die separate [MED-Outbox](ARCHITECTURE.md#freigegebene-untertitel-im-lokalen-test).

- `execute(cmd)` unterstützt ausschließlich `list`, `import`, `analyze`, `pause`, `cancel`, `edit` und `approve`. Außer beim Einlesen und Auflisten gelten `id` und `version`. Die Oberfläche muss für die Freigabe `confirmed: true` nach einer bewussten Entscheidung setzen. Die JSON-CLI hat keinen Zugang zu Schlüsselmaterial, Serverzielen oder einem Befehl zur Modellbestätigung.
- `modelBinding(cmd)`, `verifyModelRun(cmd, verifier)` und `modelReceipt(cmd)` sind ausschließlich für den vertrauenswürdigen Host vorgesehen. Die CLI kann keine Herkunft bestätigen. Der [Herkunftsnachweis](#technische-herkunft-der-übersetzung) ist an eine Fassung gebunden. Die Bestätigung der Bedeutung bleibt eine eigene Aufgabe.
- `binding(cmd)` liefert für `approved`, `sending`, `verified` und `deliveryReview` die Entscheidung, den Redaktionsbeleg, Quellhash, Tonindex, Dauer, Abschlussmanifest und, wenn vorhanden, `operation`, `scope` und die letzte gekürzte `receipt`. Der öffentliche Zustand enthält keine Versandrechte oder Vorgangs-ID.
- `dispatch(cmd, {outbox, targetJob, approval, endpoint, signal})` erhält eine vom Host bestätigte Zielbindung. Die dauerhafte `targetJob.target.editionId` stammt aus dem signierten Auftrag und kann von einer lokalen Katalog-ID abweichen. Für `publish` und `not_required` ist derselbe konkrete Wert aus `binding(cmd).evidence` als viertes Argument von `approveHandoff` erforderlich. Die ausgelieferte Fassung muss zum Bearbeitungsstand, zur geprüften Quelle, zur Tonspur und zur erwarteten Vorgängerrevision passen.
- Die Bindung wird vor dem Einreihen festgeschrieben. Ein abgebrochener Schritt zwischen den Datenbankcommits ermittelt dieselbe Operation mit identischer Freigabe erneut. Ist die Vorgangs-ID gespeichert, genügen auf dem Wiederanlauf neue Zugriffsrechte für denselben Auftrag. Keine Änderung der signierten Entscheidung. Ein abgebrochener Hostaufruf kann `sending` zurücklassen. Den aktuellen Stand mit `list` lesen und den Host mit aktueller Version erneut aufrufen. Der Host übernimmt Wiederanlauf und die erneute Abfrage des Empfängerzustands.
- Nur die bestätigte Outbox darf eine erfolgreiche Leseprüfung melden. Eine bereits übertragene Anfrage lässt sich bei nachträglicher Quelländerung nicht sicher zurückholen. Die Zustandsmaschine prüft die Quelle vor dem Senden und vor dem Speichern des Ergebnisses erneut. Ein unklarer Zustand bleibt beim Host abzugleichen.

Für den isolierten MED-1.2c.2-Host kann `dispatch` zusätzlich `singleAttempt: true` erhalten. Damit führt das Studio höchstens einen fälligen Zustellversuch aus und gibt den Arbeitsplatz während der Wartezeit frei. Der Host plant anhand von `outbox.status(operation).due` die Fortsetzung. Für einen Rückwechsel bietet die Outbox `restores()` und `resumeRestore(id, base, job, signal, true)`. Eine reine Aktualitätsprobe mit `recheck` sendet ausschließlich eine Leseanfrage. Bei fehlender Verbindung bleibt der aktuelle Stand unbekannt. Die normale Oberfläche startet keinen Testhost.

## Dialogprüfung bei neuen Importen

Unter **Zeitüberschneidungen** kannst du den Wortlaut anderer Zeilen aufklappen, die sich mit der ausgewählten Stelle überschneiden. Das funktioniert auch über Filtergrenzen hinweg. Zu sehen sind die gemeinsame Zeitspanne und, falls vorhanden, der gespeicherte deutsche Text mit Bearbeitungsstand. Ein Vorschlag ist noch offen. Prüfe beim Gegenhören, ob eine zweite Stimme, eine Fortsetzung oder eine doppelte Lesart vorliegt.

Für den Vergleich zählen die ursprünglich erkannten Zeiträume. Eine längere Lesezeit und manuell verschobene Einblendungen verändern ihn nicht. Aufklappen speichert keine Entscheidung. Bereits vor dem Import zusammengeführte Lesarten kann das Studio hier nicht mehr zeigen.

Neue Studioaufträge verwenden `dialog-v2`. Zusätzlich zu den Hinweisen auf Verneinung, Anrede, Zahlen, Zeiteinheiten, Richtung und kopierte deutsche Dialogteile prüft das Studio bei kurzen französisch-deutschen Aussagen, ob „noch nicht“ und „nicht mehr“ vertauscht sein könnten. Der Hinweis bezieht sich auf den Entwurf und bleibt auch nach einer Korrektur nachvollziehbar. Text, Einblendung und Zeiten bleiben bei der Analyse gegenüber V1 gleich. Ein positives Modellaudit und eine fehlende Warnung lassen die Bedeutung offen.

Der freiwillige Filter **Sprachwechsel** erscheint, wenn das Studio in automatisch ausgelassenen Zeilen bestimmte französische Wortgruppen findet. Er ist auch für ältere Aufträge verfügbar. Einzelne Lehnwörter und viele kurze Antworten fehlen, ein vorgelesener Titel kann einen Treffer auslösen. Musikzeilen mit Prüfgrund bleiben unter **Auffällige Stellen**. Der Filter spielt keinen Ton ab und legt keine neue Zeitgrenze fest.

Ansehen und Wechseln des Filters lassen den Prüfstand unverändert. **Auslassung bestätigen** speichert eine eigene Entscheidung, auch wenn am Text nichts geändert wurde. Zum Aufnehmen die Einblendung aktivieren, Text und Zeiten prüfen und **Stelle bestätigen** wählen. Nach jeder gespeicherten Entscheidung ist ein bisheriger lokaler Modellbeleg ungültig. Eine Freigabe erfordert einen neuen Beleg und die gesonderte Bestätigung außerhalb des Filters.

Widersprechen sich die Sprache des Erkennungsfensters und die Zuordnung als Deutsch, ist Gegenhören erforderlich. Ein verschobener Beginn darf eine weitere Stimme weder überspringen noch genau auf deren Beginn fallen. Dann bleibt die ursprüngliche Sprechzeit zur Prüfung erhalten. Eine überlappende frühere Stimme wird als möglicher Konflikt angezeigt. Als reine Musik markierte Nachbarn belegen keine zweite Stimme.

Der Analyseweg wird beim Erstimport gespeichert. Unmarkierte Altaufträge und der getrennte Pilot behalten den vorherigen Ablauf. Ein erneuter Import derselben Analyse öffnet den gespeicherten Stand. SQLite verhindert den Abschluss der Analyse mit einer abweichenden Dialogversion. Nach einem solchen Fehlversuch mit dem aktuellen Studio erneut starten. Für den Rückfall im Host die aktuelle Version mit `openStudio(base, undefined, { draftVersion: 'dialog-v1' })` für neue Importe verwenden. Auch `baseline` bleibt verfügbar. Für einen direkten Vergleich derselben Quelle eine getrennte Testdatenbank verwenden. Den alten Programmstand nicht an der neuen Datenbank betreiben.

## Technische Herkunft der Übersetzung

Der Host verwendet `tools/studio-provenance.mjs` im selben Node-Prozess wie die Studio-API. Das Modul öffnet keine Verbindung. Der Host beobachtet den tatsächlichen lokalen Transport, weist Weiterleitungen und entfernte Modelle ab und prüft den Modellstand vor und nach dem Aufruf aus einer eigenen vertrauenswürdigen Quelle. Der Host muss Modell, Lauf, Quellhash und Tonindex vor der Erfassung festlegen. Ein publizierter Modellname oder ein später aus der Prüfliste erzeugter Datensatz genügt nicht.

```js
import { captureTranslation, sealTranslationRun, createModelVerifier } from './tools/studio-provenance.mjs';

// Pro erfolgreichem Übersetzungsblock, im vertrauenswürdigen Host.
captures.push(captureTranslation({
    runId, assetRevision, audioIndex, model, backend, modelHash, endpoint,
    request, response, local: true, simulated: false, httpStatus: 200
}, privateKey));

// Nachdem der Worker abgeschlossen ist und das Studio die Fassung geprüft hat.
const binding = await studio.modelBinding(cmd);
const evidence = sealTranslationRun({binding, captures, runId, modelHash}, privateKey);
const verifier = createModelVerifier({publicKey, runId, modelHash, endpoint, evidence});
const updated = await studio.verifyModelRun(cmd, verifier);
const receipt = studio.modelReceipt(updated);
```

- `cmd` enthält aktuelle Auftrags-ID und Version. Die Schlüssel sind getrennt verwahrte Ed25519-KeyObjects für die Herkunftsprüfung. Der Host bezieht den öffentlichen Schlüssel, die Lauf-UUID in Kleinbuchstaben, den tatsächlichen Endpunkt und die Modellprüfsumme unabhängig vom vorgelegten Beleg. Für `assetRevision` und `modelHash` gelten SHA-256-Werte mit 64 kleinen Hexzeichen. Beim Modell muss eindeutig feststehen, welches lokale Modellartefakt bzw. Manifest der Hash bezeichnet. Der Host muss verhindern, dass unter demselben Namen ein anderes Modell verwendet wird.
- `endpoint` ist die tatsächliche HTTP-Adresse mit numerischem IPv4-Loopback `127.0.0.1`, explizitem Port 1 bis 65535 und genau `/api/chat` für `ollama` oder `/v1/chat/completions` für `llama.cpp`. Alle Teilversuche eines Laufs verwenden denselben Endpunkt. Bei einem Neustart belegt dessen gespeicherter Wert den damaligen Aufruf. Es erfolgt keine Verbindung zu einem inzwischen anders belegten Port.
- `request` und `response` sind die vollständigen JSON-Nutzdaten des betreffenden Aufrufs als UTF-8-String oder Bytefolge. Die signierten Prüfsummen erfassen auch Formatierung, Systemanweisung und Antwortmetadaten. Die Prüfung erwartet das nicht gestreamte Übersetzungsformat des Workers, eine regulär beendete Antwort, vollständige Sprachangaben und die ursprüngliche ID-Reihenfolge. Nur die tatsächlich verwendeten erfolgreichen Blöcke in Zeilenreihenfolge übernehmen. Bei Aufteilung nach Formatfehlern die erfolgreichen Teilantworten erfassen. Fehlgeschlagene Elternanfragen, Auditaufrufe und unbestätigte Cacheeinträge sind keine Übersetzungsbelege. Leere Läufe und fehlende Antworten bleiben offen.
- Der Host ordnet die signierten Antworten dem exakten Workerabschluss zu. `modelBinding` prüft Quelle und Abschluss erneut und bindet Tonspur, Modell, Analyse, Entwurf, Studiozeilen und Versionsnummer. Bei Zeilen mit nachträglichem Prüfbedarf bleibt die ursprüngliche Modellantwort maßgeblich. Eine redaktionell geänderte Übersetzung wird gesondert gezählt. Der Beleg bestätigt die Herkunft des Entwurfs und die Zuordnung zur bearbeiteten Fassung. Er bestätigt keine menschliche Korrektur als Modellwortlaut.
- Nach erfolgreicher Prüfung ist die Version erhöht. Mit `updated` weiterarbeiten. Bei unklarer Rückmeldung zuerst `list` und `modelReceipt` lesen. Ohne Commit dieselbe Signatur nur für die unveränderte Version erneut prüfen. Nach Korrektur, Abbruch oder zwischenzeitlich fehlender Quelle vor der Freigabe die neue Fassung erneut binden. Bei identischem Workerabschluss können die zugehörigen ursprünglichen Erfassungen erneut geprüft werden. Der Host muss die tatsächliche Laufzuordnung dabei erneut bestätigen.
- Das Studio speichert für die Herkunft nur Prüfsummen, Versionsangaben und Zähler. Die signierten Belege bleiben privat beim Host. Für den realen Weg muss `modelOrigin === 'local'` gelten und der Host muss den privaten Beleg gegen seine eigenen Nachweise prüfen. `provenance === 'verified'` allein reicht wegen der Kompatibilität zum gekennzeichneten MED-Teststarter nicht aus. Dessen zeitlich begrenzter Aufbau mit künstlichem Beobachter und Testmodell liefert `modelOrigin === 'pilot'` und keinen lokalen Modellbeleg.

Die Signaturen schützen die erfasste Zuordnung ab der Erfassung. Sie können einen bereits falsch gepaarten oder erfundenen Aufruf durch einen vertrauten Unterzeichner nicht erkennen. Auch eine richtige sprachliche Bedeutung lässt sich daraus nicht ableiten. Es gibt keinen voreingestellten Produktivhost und keine automatische Freigabe.

## Grenzen dieser Etappe

Die Studioansicht startet die zusätzliche Prüfung eines vorhandenen Laufs. Eine integrierte Bibliothekswarteschlange, automatisch verifizierte Modellantworten, eine vollständige manuelle Hörprüfung, Bedienung am echten Arbeitsplatz und ein längerer Test mit mehr als 1.000 Filmen stehen aus. Die aktuelle Oberfläche liest den Auftragsbestand einschließlich der Zeilen bei Aktualisierungen vollständig. Die Tonprüfung und die wiederholte Quellprüfung können bei großen Dateien dauern. Vor einem Bibliotheksbetrieb Ladezeit, Speicherbedarf und Abbruchdauer messen.

Für die nächste fachliche Abnahme die [private französische Blindprüfung](BLINDTEST.md) mit bestätigter deutscher Haupttonspur durchführen. Kurze Antworten, Sprechende bei lauten Effekten, überlagerte Stimmen, reine Musik und Gesang getrennt markieren. Tatsächliche Anzeige und Übersetzung unabhängig prüfen. Der [GPU-Vergleich](GPU-COMPARISON.md) bleibt ein eigener Versuch.
