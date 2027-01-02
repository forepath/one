<!-- nav: Backups -->

# Backups

Mitgeliefertes Decabill-Add-on-Modul, das einen Service auf **Speicher sichert, den der Kunde mitbringt**, und ihn wiederherstellt: den gesamten Server, Ordner, Docker-Compose-Projekte, Volumes oder Anwendungen des [Application Store](./application-store.md). Backups werden auf dem Server verschlüsselt, bevor sie ihn verlassen, laufen standardmäßig jede Nacht und funktionieren bei jedem Provider gleich. Snapshots oder Backups des Providers sind davon unabhängig und werden nicht angetastet.

Kunden öffnen **Backups** und **Backup-Ziele** im Tab **Module** des Dashboards; jeder Service mit dem Add-on zeigt auf der Seite [Servicedetails](./service-details.md) einen Tab **Backups**. Admins finden die Backups und Ziele aller Kunden im Bereich **Erweiterungen** der Seitenleiste.

Das Add-on Backups ist ein **in sich geschlossener mitgelieferter Contributor**:

- **Backend** (`libs/domains/decabill/contributors/backup-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, dem Worker-Job, E-Mails, den Skripten für die Server und einer Stammdatei (`backup-manager.contributor.ts`), die alles deklariert, was das Add-on beiträgt. Container und Anwendungen werden über Schnittstellen gelesen, die die Add-ons [Container](./container-manager.md) und Application Store erfüllen; Backups funktioniert auch ohne sie.
- **Konsole** (`libs/domains/decabill/contributors/backup-manager/console`): eine eigene Bibliothek mit der Stammdatei `backup-manager.contributor-ui.ts`, dem Service-Tab, den beiden Seiten, ihrem NgRx-Store, den Bezeichnungen der Einstellungen und den Benachrichtigungen.

## Übersicht

| Aspekt           | Detail                                                                                                                                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `backup-manager`                                                                                                                                                            |
| Modulschlüssel   | `backup-manager`                                                                                                                                                            |
| Typ              | `module` (mitgelieferter Contributor), integriertes Add-on (immer im Katalog, nicht löschbar)                                                                               |
| Optionale Module | `container-manager` und `application-store` (`optionalModules`): Sind sie für den Service aktiv, lassen sich ihre Projekte, Volumes und Anwendungen in einem Plan auswählen |
| Service-Tab      | `id: backups`, Bezeichnung `Backups`, `order: 115`                                                                                                                          |
| Navigation       | Kunde und Admin: `backups` (Backups und Wiederherstellungen aller Services) und `backup-targets`                                                                            |
| Kompatibilität   | `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (die eingebauten Systeme)                                                                          |
| Aktivierung      | Installiert die Werkzeuge im Hintergrund und legt den Plan **Nightly** an                                                                                                   |
| Deaktivierung    | Beendet die Pläne; vorhandene Backups bleiben auf dem Ziel, gelistet und wiederherstellbar. Wird abgelehnt, solange eine Wiederherstellung läuft                            |
| Preis            | Mit Preis `0` registriert; vom Admin wie bei jedem anderen Add-on einstellbar                                                                                               |

Backups ist ein **integriertes Add-on** (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Admins ordnen es Plänen wie jedes andere Add-on zu.

### Konfigurationsfelder (Katalogvorgaben)

| Schlüssel                           | Standard | Bedeutung                                                                                                                                                                |
| ----------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `BACKUPS_UNINSTALL_ON_DEACTIVATION` | `false`  | `true`: Beim Entfernen des Add-ons von einem laufenden Service werden auch die Backup-Werkzeuge vom Server entfernt. Wird immer aus dem aktuellen Katalog-Add-on gelesen |

## Ziele

Ein Ziel gehört einem Kunden und gilt für alle seine Services. Das erste Ziel ist das **Standardziel**; jederzeit kann ein anderes zum Standard werden. Admins können Ziele im Auftrag eines Kunden verwalten, gespeicherte Zugangsdaten kann aber niemand auslesen. Kunden können Ziele vorbereiten, bevor ein Service das Add-on hat. Bietet kein aktiver Tarif es an und hat es keiner ihrer Services, werden Anlegen und Ändern von Zielen abgelehnt (`403`, `code: ADDON_NOT_OFFERED`); Ansehen und Löschen bleiben möglich.

| Typ    | Verbindung                                                                                       | Anmeldung                                         |
| ------ | ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| S3     | Jeder S3-kompatible Speicher: Endpunkt (leer für AWS), Region, Bucket, Ordner                    | Zugriffsschlüssel und geheimer Schlüssel          |
| SFTP   | Server, Port, Ordner; der Host-Schlüssel wird bei der ersten Verbindung gespeichert (gepinnt)    | Passwort oder privater Schlüssel (mit Passphrase) |
| FTPS   | Server, Port, Ordner; explizites oder implizites TLS                                             | Benutzername und Passwort                         |
| FTP    | Server, Port, Ordner; die Konsole warnt, weil die Zugangsdaten unverschlüsselt übertragen werden | Benutzername und Passwort                         |
| WebDAV | URL, Ordner                                                                                      | Benutzername und Passwort (optional)              |

Der Verbindungstest und jedes Backup prüfen den SFTP-Host-Schlüssel auf dieselbe Weise. Verwendet werden nur die gespeicherten Schlüsseltypen: Ein gespeicherter Schlüssel genügt, auch wenn der Server weitere Typen anbietet. Zeigt der Server einen anderen Schlüssel oder bietet er keinen gespeicherten Typ mehr an, wird der Zugriff verweigert, bis Sie den neuen Schlüssel eintragen. Um einen Schlüssel selbst einzutragen, fügen Sie die Zeile aus der Schlüsseldatei des Servers ein, zum Beispiel `ssh-ed25519 AAAA...`. Die gespeicherten Schlüssel gehören zu Server und Port: Sie bleiben erhalten, wenn sich nur Ordner oder Anmeldung ändern, und werden entfernt, wenn sich Server oder Port ändern. Über die API lassen Sie `hostKeys` weg, um sie zu behalten; eine leere Liste entfernt sie, und die nächste Verbindung vertraut dem Schlüssel, den der Server zeigt.

**Verbindung testen** läuft auf dem Server eines Service des Kunden, nie von Decabill aus: Der Server schreibt eine kleine Datei, liest sie zurück und löscht sie. Ändert sich die Adresse eines Ziels, müssen die Zugangsdaten erneut eingegeben werden. Gespeicherte Zugangsdaten gehen so nur an den Server, für den sie eingegeben wurden.

Ein Ziel, das einem Plan fest zugeordnet ist oder gerade von einem Backup oder einer Wiederherstellung verwendet wird, lässt sich nicht löschen. Beim Löschen verschwinden das Ziel und die Liste seiner Backups aus Decabill; die Daten auf dem Ziel bleiben.

## Pläne

Ein Plan legt fest, **was** gesichert wird, **wann**, **wohin** und **wie lange** es aufbewahrt wird. Ein Service kann bis zu 20 Pläne haben.

| Teil         | Möglichkeiten                                                                                                                                                                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inhalt       | Gesamter Server oder eine beliebige Mischung aus Ordnern, Anwendungen, Compose-Projekten und Docker-Volumes; Einträge, die ausgelassen werden                                                                                                                        |
| Zeitplan     | Alle 1, 2, 3, 4, 6, 8 oder 12 Stunden, täglich, wöchentlich oder monatlich, in einer wählbaren Zeitzone                                                                                                                                                              |
| Ziel         | **Standardziel** (folgt einer Änderung des Standards) oder ein festes Ziel. Ältere Backups bleiben auf dem Ziel, auf dem sie erstellt wurden                                                                                                                         |
| Verfahren    | **Inkrementell** (nur Änderungen werden gespeichert; auf Wunsch jede Woche, jeden Monat oder jedes Quartal eine neue komplette Kopie) oder **Vollständig** (jedes Backup ist eine komplette, unabhängige Kopie)                                                      |
| Aufbewahrung | Anzahl täglicher, wöchentlicher und monatlicher Backups (Standard 7, 4 und 3). Backups der letzten 24 Stunden bleiben immer erhalten                                                                                                                                 |
| Container    | Weiterlaufen lassen (Standard), [für eine konsistente Kopie anhalten](#konsistente-kopie-mit-angehaltenen-containern) oder beenden, bis alles hochgeladen ist. Tasks eines [Swarms](#server-in-einem-docker-swarm) werden nie beendet, können aber angehalten werden |

Beim Aktivieren des Add-ons entsteht der Plan **Nightly**: gesamter Server, inkrementell, Standardziel, zu einer über die Services verteilten Uhrzeit zwischen 01:00 und 05:00. Ohne Ziel bleibt der Plan aktiv und zeigt **Wartet auf ein Ziel**; der Tab, die Zusammenfassung und die Aufgabenliste des Teams weisen darauf hin. Er startet von selbst, sobald ein Ziel vorhanden ist.

### Was ein Backup enthält

- **Gesamter Server**: alle Dateien auf lokalen Dateisystemen, ohne temporären Speicher (`/tmp`, `/run`, Swap), systemd-Journal, Container-Images und Netzlaufwerke.
- **Projekte und Anwendungen**: der Projektordner, seine Volumes und die eingebundenen Ordner.
- **Datenbanken** werden im laufenden Betrieb exportiert: PostgreSQL, MySQL, MariaDB und MongoDB in Containern und, beim gesamten Server, auf dem Server selbst. Schlägt ein Export fehl, wird das Backup **mit Hinweisen abgeschlossen**; die Dateien der Datenbank sind in jedem Fall enthalten.

Jeder Backup-Satz wird bei FTP- und FTPS-Zielen nach dem Hochladen geprüft, bei den anderen einmal pro Woche. Findet eine Prüfung Fehler, beginnt das nächste Backup eine neue komplette Kopie.

Volumes, hinter denen ein anderer Ordner des Servers steht (Treiberoptionen mit `bind` sowie die Volumes von Swarm-Diensten, die Decabill an einen Server bindet), werden aus diesem Ordner gelesen. Docker zeigt ihre Daten am üblichen Einhängepunkt nur, solange ein Container sie verwendet; ein leerer Einhängepunkt wird nie gesichert, als wären es die Daten. Fehlt der Ordner eines gebundenen Volumes oder wurde er geleert, steht das in den Hinweisen des Backups. Gab es sonst nichts zu sichern, schlägt es fehl.

### Links in Ordnern von Containern

Ein Container kann einen Ordner in seinen Volumes durch einen Link auf eine beliebige Stelle des Servers ersetzen. Backups und Wiederherstellungen laufen als root, deshalb folgt Decabill einem solchen Link nie:

- **Links werden als Links gesichert.** Ihr Ziel gehört nur zum Backup, wenn dessen Ordner ebenfalls ausgewählt ist.
- **Ausgelassen** wird ein ausgewählter Ordner, der nur über einen Link in einem Ordner erreichbar ist, in den Container schreiben können. Das Backup wird mit einem Hinweis abgeschlossen, der ihn nennt. Wählen Sie stattdessen den Ordner aus, zu dem der Link führt.
- **Wiederherstellungen werden abgelehnt**, wenn ein solcher Link bestimmt, wohin die Dateien gelangen. Wählen Sie einen anderen Ordner.
- Links außerhalb dieser Ordner, zum Beispiel `/srv/data` auf einem anderen Datenträger, funktionieren wie gewohnt. Nur Links nach `/etc`, `/root/.ssh` oder `/var/spool` werden nie verfolgt, außer sie liegen direkt in `/`, `/etc` oder `/var`, wie `/etc/init.d` auf Red-Hat-Systemen: Wählen Sie den tatsächlichen Ordner aus.
- **Nicht mehr vorhandene Container:** Decabill merkt sich, welche Ordner bei einem Backup oder einer Wiederherstellung mit Containern verbunden waren, höchstens 5.000. Ein Link bleibt auch unsicher, nachdem sein Container entfernt wurde. Ein Container, den es nur zwischen zwei Backups gab, ist nicht bekannt.
- **Docker muss antworten:** Ist Docker installiert, antwortet aber nicht, wird nichts gesichert oder wiederhergestellt, weil die Ordner der Container nicht bekannt sind. Das gilt nicht, wenn Sie Docker absichtlich abgeschaltet haben, und nicht für die Wiederherstellung eines ganzen Servers.
- **Zweiter Pfad zum selben Ordner:** Binden Sie einen Ordner eines Containers selbst an einer weiteren Stelle ein (`mount --bind`), erkennt Decabill nicht, dass Container dort schreiben. Wählen Sie den ursprünglichen Ordner aus.

### Netzlaufwerke

Ein Netzlaufwerk, dessen Server nicht antwortet, wird ausgelassen, und alles andere wird gesichert. Gehört es zur Auswahl, nennt es ein Hinweis. Wiederherstellungen auf ein solches Laufwerk werden abgelehnt.

### Konsistente Kopie mit angehaltenen Containern

Dateien, die sich während der Kopie ändern, passen danach möglicherweise nicht zueinander. Mit **Container für eine konsistente Kopie anhalten** (je Plan, standardmäßig aus) stammen alle Dateien aus demselben Moment, und die Container stehen nur Sekunden still:

1. Datenbanken werden wie immer exportiert.
2. Die Daten werden im laufenden Betrieb an eine zweite Stelle auf dem Server kopiert, danach noch einmal alles, was sich inzwischen geändert hat.
3. Alle Container, die in diese Daten schreiben können, werden angehalten, auch Tasks eines Swarms. Nur die letzten Änderungen werden kopiert, dann laufen die Container weiter.
4. Das Backup wird aus der Kopie hochgeladen, und die Kopie wird entfernt.

- **Eine solche Kopie entspricht dem Zustand nach einem Stromausfall.** Datenbanken können damit in der Regel starten, aber nichts wurde ordentlich geschlossen. Für Datenbanken bleiben die Datenbankexporte das wichtigste Backup.
- **Längste Pause**: 5 bis 300 Sekunden, standardmäßig 60. Ein Timer auf dem Server beendet die Pause, auch wenn das Backup abgebrochen wird, die Verbindung abreißt oder Decabill nicht erreichbar ist. Ein Neustart des Servers beendet sie ebenfalls.
- **Freier Speicherplatz**: Die zweite Kopie braucht Platz für die Daten und eine Reserve (5 % des Datenträgers, mindestens 1 GiB). Fehlt er, wird nichts angehalten.
- **Nicht konsistent**: Reicht die Zeit nicht, wurde ein Container während der Pause ersetzt oder fortgesetzt, fehlt der Platz oder schlägt die Kopie fehl, laufen die Container weiter, und das Backup wird mit einem Hinweis abgeschlossen, der den Grund nennt. Seine Dateien entsprechen dann denen eines Backups ohne Pause.
- **Ersetzter Ordner**: Ersetzt ein Container einen Ordner zwischenzeitlich durch einen Link, wird nie von der neuen Stelle kopiert. Geschieht das, bevor die Kopie beginnt, wird der Ordner ohne Pause gesichert, und die Hinweise nennen ihn.
- Container, die jemand anderes angehalten hat, bleiben angehalten. Solange lassen sich ihre Datenbanken nicht exportieren.
- Daten auf Netzwerkspeicher werden nicht auf den Server kopiert; die Hinweise nennen solche Ordner. Beim gesamten Server gehören Netzwerkfreigaben ohnehin nicht zum Backup.
- Beenden und Anhalten schließen sich aus. Pläne ohne diese Option arbeiten wie bisher.

## Wiederherstellung

| Was                | Wohin                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------- |
| Dateien und Ordner | An den ursprünglichen Ort oder in einen anderen Ordner                                       |
| Compose-Projekte   | In ihren ursprünglichen Ordner, mit Volumes; Datenbanken werden aus dem Export eingespielt   |
| Docker-Volumes     | In das Volume mit demselben Namen                                                            |
| Datenbankexporte   | Als Dateien in einen Ordner                                                                  |
| Gesamter Server    | Auf einen Server mit derselben Betriebssystemversion und Architektur; er startet am Ende neu |

Jede Wiederherstellung kann auf **denselben oder einen anderen Service desselben Kunden** gehen, für den das Add-on aktiv ist. Bevor etwas ersetzt wird, erstellt Decabill ein **Sicherheits-Backup** (abschaltbar); schlägt es fehl, wird nichts verändert. Vorhandene Projekte und Volumes werden nur ersetzt, wenn das ausdrücklich erlaubt ist.

Die Wiederherstellung des **gesamten Servers** behält, was der Zielserver braucht, um erreichbar zu bleiben: Bootloader und Kernel, Datenträger, Netzwerk, Hostname, SSH-Zugang und Schlüssel sowie alles, was Decabill verwaltet (zum Beispiel den Node-Agent). Dateien unter `/mnt` und `/media`, wo meist zusätzliche Datenträger liegen, bleiben ebenfalls außen vor; die Wiederherstellung weist darauf hin, und sie lassen sich als Dateien wiederherstellen. Sie muss in der Konsole ausdrücklich bestätigt werden.

Container, die zu keinem Compose-Projekt gehören, starten nach der Wiederherstellung des gesamten Servers nicht wieder, weil ihr Startbefehl nicht Teil des Backups ist. Ihre Volumes und Ordner sind wieder da: Starten Sie sie selbst.

Um die Daten eines Datenbankcontainers zurückzuholen, stellen Sie sein **Projekt** wieder her: Der Export wird eingespielt, bevor sich die Anwendungen verbinden.

Lässt sich ein Projekt nicht vollständig wiederherstellen, bleiben seine Container gestoppt, weil ein Teil seiner Dateien alt und ein Teil neu ist. Ein Hinweis nennt das Projekt, auch wenn die Wiederherstellung unterbrochen wurde (zum Beispiel durch einen Neustart des Servers): Stellen Sie es erneut wieder her, oder starten Sie es unter Container so, wie es ist. Endet eine Wiederherstellung, bevor sie etwas geschrieben hat, starten die Container von selbst wieder.

### Server in einem Docker-Swarm

Tasks eines Swarms laufen als Container auf einem Server, über sie entscheidet aber nur der Swarm: Docker ersetzt einen angehaltenen Task sofort. Decabill hält sie deshalb nie an und startet sie nie.

| Teil                                                         | Im Backup eines Servers                                                                                                                                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Volumes auf diesem Server                                    | Ja, im laufenden Betrieb oder mit [angehaltenen Containern](#konsistente-kopie-mit-angehaltenen-containern) kopiert. Beim **Beenden der Container** laufen die Tasks weiter, und das Backup nennt ihre Dienste in seinen Hinweisen |
| Datenbanken von Tasks auf diesem Server                      | Ja, als Export; er ist die bessere Quelle als die kopierten Dateien                                                                                                                                                                |
| Tasks, Volumes und Datenbanken auf anderen Servern           | Nein. Jeder Server des Swarms braucht einen eigenen Plan                                                                                                                                                                           |
| Compose-Datei und `.env` eines Stacks                        | Nein. Sie liegen in Decabill, nicht auf dem Server; bewahren Sie eine Kopie auf                                                                                                                                                    |
| Der Swarm selbst (Mitgliedschaft, Dienste, Netze, Schlüssel) | Nein                                                                                                                                                                                                                               |

So stellen Sie Daten eines Stacks wieder her:

1. Skalieren Sie die Dienste, die das Volume verwenden, im [Swarm](./container-manager.md) auf 0. Solange einer ihrer Tasks läuft, wird die Wiederherstellung des Volumes oder von Dateien darin abgelehnt, bevor sich etwas ändert. Das gilt auch für Dienste, die immer wieder fehlschlagen und neu starten. Startet ein Task, während ein normales Volume geschrieben wird, endet die Wiederherstellung als fehlgeschlagen und nennt den Dienst: Skalieren Sie ihn auf 0 und stellen Sie erneut wieder her. Ein globaler Dienst lässt sich nicht skalieren: Entfernen Sie seinen Stack und stellen Sie ihn danach wieder bereit.
2. Stellen Sie das Volume auf dem Server wieder her, auf dem es liegt.
3. Skalieren Sie die Dienste wieder hoch.
4. Bei Datenbanken bleibt der Export unter `/var/lib/decabill/backup-manager/exports` auf dem Server liegen, weil kein Task läuft, der ihn aufnehmen könnte. Spielen Sie ihn ein, wenn die kopierten Dateien nicht verwendbar sind, bei PostgreSQL zum Beispiel mit `docker exec -i <Container> psql -U <Benutzer> -d postgres < <Datei>`. Läuft bereits wieder ein Task des Dienstes auf dem wiederhergestellten Volume, spielt Decabill den Export dort ein: Andere Verbindungen zur Datenbank werden beendet und neue bis zum Abschluss ferngehalten. Siehe [Wenn das Einspielen fehlschlägt](#wenn-das-einspielen-fehlschlägt).

Volumes, die Decabill an einen Server bindet, sind während der Wiederherstellung gesperrt: Ihre Dienste können erst starten, wenn alle Daten da sind. Schlägt die Wiederherstellung fehl oder startet der Server währenddessen neu, bleiben sie aus, statt mit leeren oder halb wiederhergestellten Daten zu starten. Stellen Sie erneut wieder her, um die Sperre zu öffnen. Eine abgeschlossene Wiederherstellung vermerkt auf dem Server, wann sie lief und wie alt das Backup ist; der [Swarm](./container-manager.md#lokale-daten-auf-einen-anderen-server-umziehen) nutzt das, wenn ein Dienst umzieht. Bricht sie ab, bevor etwas geschrieben wurde, zum Beispiel weil das Ziel nicht erreichbar ist, wird alles in den vorherigen Zustand zurückversetzt, und der Dienst kann starten.

Einzelne Dateien und Ordner in einem solchen Volume werden unter derselben Sperre wiederhergestellt. Fehlt das Volume oder ist es gesperrt, wird das abgelehnt, weil einzelne Dateien es nicht vollständig machen: Stellen Sie dann das gesamte Volume wieder her.

#### Wenn das Einspielen fehlschlägt

- **Vorherige Daten zurück:** Lässt sich der Export nicht in den laufenden Task einspielen, spielt Decabill die vorherigen Daten wieder ein und lässt erst danach Verbindungen zu. Die Wiederherstellung meldet das als Hinweis.
- **Task ersetzt:** Startet der Container vor dem Einspielen neu oder ersetzt ihn der Swarm, wird nichts eingespielt, und der neue Container öffnet mit den vorherigen Daten. Geschieht es während des Einspielens, spielt Decabill die vorherigen Daten wieder ein; ein Volume, das Decabill an den Server bindet, bleibt stattdessen gesperrt.
- **Datenbank geschlossen:** Lassen sich auch die vorherigen Daten nicht wieder einspielen oder bricht die Wiederherstellung während des Einspielens ab, kommt niemand in die halb gefüllte Datenbank, und die Wiederherstellung endet als fehlgeschlagen. Ein Volume, das Decabill an den Server bindet, ist zusätzlich gesperrt. Der Ausweg: Skalieren Sie den Dienst auf 0 und stellen Sie das Volume erneut wieder her.
- **Nicht eingespielt:** Dienste im Netzwerk des Servers (`host`) bleiben unangetastet, weil sich ihre Verbindungen nicht fernhalten lassen, ohne den Server abzuschneiden. Der Export bleibt auf dem Server.
- **Zustandsprüfung:** Eine Zustandsprüfung (Health Check), die sich an der Datenbank anmeldet, schlägt fehl, solange sie geschlossen ist, und der Swarm würde den Container mitten im Einspielen ersetzen. Decabill führt die Prüfung vorher aus und spielt nichts ein, wenn sie fehlschlägt. Um das Backup zu verwenden, skalieren Sie den Dienst auf 0 und stellen Sie das Volume wieder her; Prüfungen wie `pg_isready` melden sich nicht an und funktionieren.
- **Zu wenig Speicherplatz:** Vor dem Einspielen sichert Decabill die Daten, die die Datenbank gerade enthält. Fehlt dafür der Platz (5 % des Datenträgers, höchstens 1 GiB, bleiben immer frei), wird nichts eingespielt, und die Wiederherstellung meldet das als Hinweis. Passen schon die Exporte des Backups nicht auf den Server, endet die Wiederherstellung als fehlgeschlagen, bevor etwas geändert wird.
- **Unvollständiger Export:** Ein abgeschnittener Export wird nie eingespielt, und für ihn wird nichts entfernt. Decabill vermerkt die Größe jedes Exports beim Backup und vergleicht sie vor dem Einspielen; bei älteren Backups ohne diese Angabe wird nur das Ende des Exports geprüft.
- **Mehrere Exporte für eine Datenbank:** Enthält ein Backup Exporte mehrerer Tasks eines Dienstes und läuft auf diesem Server nur einer davon, wird nur dessen Export eingespielt. Die übrigen bleiben auf dem Server, und die Wiederherstellung meldet das als Hinweis. Das gilt auch, wenn der Swarm den Task mitten im Einspielen ersetzt.
- **Geändertes Passwort:** Der Export eines gesamten Datenbankservers bringt dessen Passwörter mit. Funktioniert das Passwort in den Einstellungen des Dienstes nach dem Einspielen nicht mehr, meldet die Wiederherstellung das als Hinweis. Ändern Sie eines davon, damit beide übereinstimmen.

Die Exporte und, falls das Einspielen begonnen hatte, die vorherigen Daten bleiben unter `/var/lib/decabill/backup-manager/exports`. Die Namen dieser Kopien enthalten die Zeit (UTC) und beginnen damit, was aus den Daten geworden ist:

| Name               | Bedeutung                                                                                                                                   | Entfernt                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `put-back-…`       | Das Einspielen schlug fehl, und diese Daten wurden vollständig in die Datenbank zurückgeholt. Die Kopie ist nur noch eine Vorsichtsmaßnahme | Nach 14 Tagen, durch das nächste Backup oder Einspielen einer Datenbank                                                                     |
| `before-restore-…` | Die Wiederherstellung wurde nicht abgeschlossen. Diese Kopie ist möglicherweise alles, was von den vorherigen Daten übrig ist               | Nie durch Decabill. Das Protokoll jedes Backups nennt Anzahl und Größe. Löschen Sie die Kopien selbst, wenn sie nicht mehr gebraucht werden |

Nach einem erfolgreichen Einspielen wird die zugehörige Kopie sofort entfernt. PostgreSQL wird mit anderen Anmelderegeln geschlossen, die nur im laufenden Container gelten; die `pg_hba.conf` im Datenordner wird nie geändert. MySQL, MariaDB und MongoDB werden im Netzwerk geschlossen, MySQL und MariaDB sind außerdem schreibgeschützt: Ein Programm im Datenbankcontainer mit Administratorrechten kann trotzdem schreiben. Jede Sperre endet mit dem Container: Ein Volume, das nicht von Decabill gebunden ist, ist nach einem Neustart des Containers wieder offen, auch mit halb eingespielten Daten.

Der Zustand des Swarms im Ordner von Docker (Mitgliedschaft und Schlüssel, meist `/var/lib/docker/swarm`) wird nie ersetzt; Ordner darüber werden ohne ihn wiederhergestellt.

#### Einen Swarm-Dienst auf einen anderen Server umziehen

Ein Dienst mit lokalen Daten ist an einen Server gebunden, und seine Daten ziehen nicht von selbst um. Der Weg führt über ein Backup:

1. Skalieren Sie den Dienst auf 0, damit nichts mehr geschrieben wird.
2. Sichern Sie seine Volumes und warten Sie, bis das Backup ohne Hinweise zu ihnen abgeschlossen ist.
3. Stellen Sie die Volumes mit einem **anderen Service** als Ziel wieder her: dem Server, auf den der Dienst umziehen soll. Die Volumes behalten dort ihre ID; über ihren Pfad eingebundene Ordner kommen unter demselben Pfad zurück.
4. Wählen Sie im Tab **Volumes** des [Swarms](./container-manager.md#lokale-daten-auf-einen-anderen-server-umziehen) für die Volumes **Auf anderen Server umziehen**; das ändert die Bindung des Dienstes. Solange die Daten nicht auf dem neuen Server liegen, wird das abgelehnt.
5. Skalieren Sie den Dienst wieder hoch und prüfen Sie die Daten.

Das alte Volume bleibt auf dem alten Server und gilt ab dann als veraltet. Löschen Sie es, wenn Sie es nicht mehr brauchen. Ist der alte Server ausgefallen, entfällt das Backup, und Sie stellen das letzte wieder her; schalten Sie den alten Server vorher aus, damit der Dienst nie doppelt läuft.

Die Wiederherstellung des **gesamten Servers** auf ein Mitglied eines Swarms wird abgelehnt: Entfernen Sie den Server zuerst aus dem Swarm. Der wiederhergestellte Server gehört zu keinem Swarm, unabhängig davon, was er vorher war. Fügen Sie ihn wieder hinzu und stellen Sie die Stacks bereit; Exporte ihrer Datenbanken liegen im oben genannten Ordner. Volumes, die an den Server gebunden waren, kommen mit ihren Daten und ihrer ID zurück.

### Anwendungen nach dem Verlust eines Servers

Wiederhergestellte Volumes behalten die Angabe, zu welchem Projekt oder welcher Anwendung sie gehören. Ältere Backups enthalten sie nicht; sie wird dann aus der Compose-Datei im Backup übernommen, wenn diese das Volume eindeutig deklariert. Sonst wird das Volume ohne diese Angabe angelegt, und der Store lehnt es ab, eine Anwendung darauf zu installieren.

**Der Service ist noch derselbe** (zum Beispiel wurde sein Server repariert): Stellen Sie die Anwendung oder den gesamten Server wieder her. Der Store kennt die Anwendung weiterhin; Aktualisieren, erneutes Bereitstellen und Entfernen funktionieren wie zuvor.

**Die Daten kommen auf einen neuen Service:** Nach der Wiederherstellung läuft die Anwendung dort, der Store des neuen Service kennt sie aber nicht. So verwalten Sie sie wieder im Store:

1. Bestellen Sie den neuen Service mit den Add-ons Backups, Container und Application Store.
2. Stellen Sie die Anwendung (**Projekte**) oder den gesamten Server mit dem neuen Service als Ziel wieder her. Prüfen Sie, ob die Anwendung funktioniert. Haben Sie nur ihr Projekt wiederhergestellt, antwortet ihre Webadresse erst nach Schritt 5 wieder, weil der Store dann den gemeinsamen Traefik installiert.
3. Notieren Sie die Passwörter und Schlüssel aus der Datei `.env` des Projekts (`/opt/compose/as-<name>/.env`). Die erneute Installation überschreibt diese Datei, die wiederhergestellte Datenbank akzeptiert nur die alten Passwörter, und manche Anwendungen können ihre Daten ohne die alten Schlüssel nicht lesen.
4. Entfernen Sie das Projekt unter **Container** ohne seine Volumes. Eine Installation über die laufende Kopie wird abgelehnt.
5. Installieren Sie dieselbe Anwendung in derselben Version und unter demselben Namen im Store und geben Sie die alten Passwörter und Schlüssel ein. Sie arbeitet mit den wiederhergestellten Volumes weiter.

Haben Sie nur die Volumes wiederhergestellt, läuft noch nichts: Weiter geht es mit Schritt 5. Aktualisieren Sie die Anwendung erst, wenn sie wieder funktioniert.

### Wiederherstellungspaket

Kunden können für jeden Service ein **Wiederherstellungspaket** herunterladen: eine Textdatei mit den Ordnern und Verschlüsselungspasswörtern seiner Backups. Zusammen mit den Zugangsdaten des Ziels lassen sich die Backups damit mit [restic](https://restic.net) und ohne Decabill öffnen. Der Download benötigt das Kontopasswort und, falls eingerichtet, den zweiten Faktor. Admins können es nicht herunterladen.

## Werkzeuge auf dem Server

| Werkzeug | Version  | Zweck                                              |
| -------- | -------- | -------------------------------------------------- |
| restic   | `0.20.0` | Verschlüsselte, deduplizierte Backup-Sätze         |
| rclone   | `1.76.1` | Verbindung zu SFTP-, FTPS-, FTP- und WebDAV-Zielen |

Beide werden mit festen Prüfsummen nach `/opt/decabill-backup` installiert (amd64 und arm64) und berühren keine Pakete der Distribution. Der Tab zeigt eine fehlgeschlagene Installation an und bietet einen neuen Versuch. Backups und Wiederherstellungen laufen auf dem Server als eigenständige systemd-Units und laufen weiter, wenn die Verbindung zu Decabill abbricht. Pro Server läuft immer nur eines davon.

## REST-API

| Zielgruppe | Methode | Pfad                                                                                    | Scope           |
| ---------- | ------- | --------------------------------------------------------------------------------------- | --------------- |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/backup-manager` (Status und Pläne)      | `backups:read`  |
| Kunde      | GET     | `…/backup-manager/content-options` (Projekte, Volumes und Anwendungen)                  | `backups:read`  |
| Kunde      | POST    | `…/backup-manager/setup` (Werkzeuge erneut installieren)                                | `backups:write` |
| Kunde      | POST    | `…/backup-manager/plans`; PUT, DELETE `…/plans/{planId}`; POST `…/plans/{planId}/run`   | `backups:write` |
| Kunde      | POST    | `…/backup-manager/recovery-kit` (Kontopasswort und zweiter Faktor)                      | `backups:write` |
| Kunde      | GET     | `/contributor/addon/backup-manager/services`                                            | `backups:read`  |
| Kunde      | GET     | `/contributor/addon/backup-manager/targets`, `…/targets/{id}`                           | `backups:read`  |
| Kunde      | POST    | `…/targets`; PUT, DELETE `…/targets/{id}`; POST `…/targets/{id}/default`, `…/{id}/test` | `backups:write` |
| Kunde      | GET     | `…/backups`, `…/backups/{id}`, `…/backups/{id}/browse`                                  | `backups:read`  |
| Kunde      | POST    | `…/backups/{id}/cancel`, `…/backups/{id}/restore`; DELETE `…/backups/{id}` (`keepData`) | `backups:write` |
| Kunde      | GET     | `…/restores`, `…/restores/{id}`                                                         | `backups:read`  |
| Kunde      | POST    | `…/restores/{id}/cancel` (nur, bevor etwas verändert wird)                              | `backups:write` |
| Admin      | gleich  | Dieselben Pfade unter `/admin/billing/…`, ohne das Wiederherstellungspaket              | `backups:admin` |

Die Servicedetails enthalten `addonSummaries['backup-manager']` (`planCount`, `waitingForTarget`, `failing`, `lastSuccessAt`, `nextRunAt`). `DELETE …/backups/{id}?keepData=true` entfernt nur den Eintrag, zum Beispiel wenn kein Server das Ziel mehr erreicht.

## Regelmäßige Jobs und Einstellungen

| Job             | Intervall                                  | Aufgabe                                                                                                                             |
| --------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `backup-runner` | `BILLING_BACKUPS_INTERVAL` (Standard 30 s) | Startet fällige Backups, verfolgt laufende Backups und Wiederherstellungen, wendet die Aufbewahrung an und meldet überfällige Pläne |

| Einstellung                    | Standard        | Bedeutung                                                                                |
| ------------------------------ | --------------- | ---------------------------------------------------------------------------------------- |
| `BILLING_BACKUPS_INTERVAL`     | `30000`         | Intervall des Workers (ms); Neustart erforderlich                                        |
| `BILLING_BACKUPS_CONCURRENCY`  | `5`             | Gleichzeitig kontaktierte Server                                                         |
| `BILLING_BACKUPS_TIMEZONE`     | `Europe/Berlin` | Zeitzone des Plans **Nightly**                                                           |
| `BILLING_BACKUPS_MAX_HOURS`    | `24`            | Längste Laufzeit eines Backups oder einer Wiederherstellung                              |
| `BILLING_BACKUPS_HISTORY_DAYS` | `90`            | Wie lange fehlgeschlagene und abgebrochene Läufe im Verlauf bleiben                      |
| `BILLING_BACKUPS_SAFETY_DAYS`  | `14`            | Wie lange vor einer Wiederherstellung erstellte Sicherheits-Backups auf dem Ziel bleiben |

Die Einstellungen stehen unter **Administration → Einstellungen → Add-ons → Backups**.

Ein Plan ist **überfällig**, wenn er doppelt so lange wie sein Intervall, mindestens einen Tag, kein verwendbares Backup hatte. Gesperrte Services werden erst wieder gesichert, wenn die Sperre aufgehoben ist.

## Node-Agent

Mit einem verbundenen [Node-Agent](./node-agent.md) läuft jeder Befehl über den Agent (Zwecke `backup-manager` und `backup-manager-setup` in dessen Aktionsverlauf), sonst über SSH.

## Sicherheit

- Backups werden auf dem Server mit einem zufälligen Passwort je Service verschlüsselt; der Speicheranbieter sieht nur verschlüsselte Daten, auch bei FTP-Zielen
- Zugangsdaten der Ziele und Verschlüsselungspasswörter sind verschlüsselt gespeichert, werden nie von der API zurückgegeben und erscheinen nie in Protokollen, Webhooks oder dem Aktionsverlauf
- Auf dem Server liegen Zugangsdaten nur im Arbeitsspeicher (`tmpfs`, nur root), solange ein Lauf sie benötigt
- Decabill verbindet sich nie selbst mit einem Ziel; Tests laufen auf dem eigenen Server des Kunden
- Kundenrouten erfordern, dass Service, Ziel oder Backup dem Kunden gehören (sonst 404); Admin-Routen erfordern ADMIN oder MANAGER und `backups:admin`
- Kunden können nur auf eigene Services wiederherstellen; Quelle und Ziel werden beide geprüft
- Ordner werden vor einer Wiederherstellung gegen Systempfade geprüft, und noch einmal auf dem Server, wo Links das tatsächliche Ziel zeigen; Links, die ein Container angelegt haben könnte, werden nie verfolgt, auch wenn er sie erst während eines Backups oder einer Wiederherstellung anlegt; Namen und Pfade werden maskiert und wörtlich übergeben
- Wer auf ein Ziel schreiben darf, kann die Backups dort auch löschen. Wo das wichtig ist, sollte ein Bucket mit Versionierung oder Object Lock verwendet werden. Siehe [DR-011](../security/accepted-risks.md#dr-011-backups-auf-speicher-des-kunden)

## Benachrichtigungen

| Ereignis                                            | Kanal                 | Wann                                                                                                       |
| --------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `backup.completed`                                  | Webhook               | Ein Backup wurde abgeschlossen (auch mit Hinweisen)                                                        |
| `backup.failed`                                     | Webhook, live, E-Mail | Ein Backup ist fehlgeschlagen                                                                              |
| `backup.overdue`                                    | Webhook, live, E-Mail | Ein Plan hatte länger als vorgesehen kein verwendbares Backup (einmalig)                                   |
| `backup_restore.completed`, `backup_restore.failed` | Webhook, live         | Eine Wiederherstellung wurde beendet                                                                       |
| `backup_target.missing`                             | Webhook, live         | Der Kunde hat kein Ziel, aber ein Service wartet darauf                                                    |
| `addon.action_performed`                            | Webhook               | Ein Benutzer hat ein Ziel, einen Plan, ein Backup oder eine Wiederherstellung geändert (Audit `backups.*`) |

E-Mails nutzen die Routing-Gruppe **Service** (siehe [E-Mail-Benachrichtigungen](./email-notifications.md)). Die [Aufgabenzentrale](./action-center.md) listet Services mit fehlgeschlagenen oder überfälligen Backups und Services ohne Ziel. Payloads enthalten nie Adressen, Zugangsdaten, Dateinamen oder Ausgaben eines Backups. Die Diagramme **Backup size**, **New data per backup** und **Backup duration** erscheinen im Abschnitt Monitoring des Service ([Service-Metriken](./service-metrics.md)).

## Verwandte Themen

- [Add-ons](./addons.md)
- [Container](./container-manager.md)
- [Application Store](./application-store.md)
- [Servicedetails](./service-details.md)
- [Akzeptierte Risiken](../security/accepted-risks.md)
