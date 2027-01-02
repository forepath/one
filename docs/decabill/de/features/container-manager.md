<!-- nav: Container -->

# Container

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) alle Docker-Ressourcen des Hosts eines Service zeigt (Compose-Projekte, Container, Images, Volumes, Netzwerke), mit Nutzungsverlauf, Logs und grundlegenden Aktionen.

Das Add-on Container ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`libs/domains/decabill/contributors/container-manager/backend`): eine eigene Bibliothek mit Controllern, Services, Entities, Repositories, Einstellungen, Jobs und einer Stammdatei (`container-manager.contributor.ts`), die alles nennt, was sie beiträgt. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Metriken, Einstellungen, `getServiceSummary`).
- **API** (`libs/domains/decabill/contributors/container-manager/api`): die Schnittstellen und Typen, die andere Add-ons verwenden.
- **Konsole** (`libs/domains/decabill/contributors/container-manager/console`): eine eigene Bibliothek mit der Stammdatei `container-manager.contributor-ui.ts`, dem Service-Tab, den Seiten der Swarms, NgRx-Store, HTTP-Services, Typen und Texten. Andere Add-ons verwenden sie über `CONTAINER_MANAGER_CONSOLE` und `SWARM_VOLUMES_DIALOG` aus dem API-Teil.

## Übersicht

| Aspekt           | Details                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `container-manager`                                                                          |
| Modulschlüssel   | `container-manager`                                                                          |
| Typ              | `module` (eigener Contributor; auch über `DYNAMIC_ADDON_MODULES` ladbar)                     |
| Service-Tab      | `id: container-manager`, Bezeichnung `Container`, `order: 100`                               |
| Bereitstellung   | `provision` / `teardown` tun nichts (Docker ist auf dem integrierten Host bereits vorhanden) |
| Preise           | Mit Preis `0` angelegt; vom Admin wie jedes andere Add-on konfigurierbar                     |

Das Add-on Container ist ein **integriertes Add-on**: Decabill hält sein Katalog-Add-on in jedem Mandanten vor (beim Start mit Preis `0` angelegt; ein vorhandenes Katalog-Add-on des Moduls wird samt Konfiguration übernommen). Integrierte Add-ons sind immer aktiv und können nicht gelöscht werden; Schlüssel, Implementierungstyp und Modulschlüssel sind fest. Name, Beschreibung, Preise, Standardwerte, Kompatibilität, Unter-Add-ons und Zähler bleiben konfigurierbar. Im Katalog zu stehen bietet es noch nirgends an: Hängen Sie es wie jedes andere Add-on an: in den Add-on-Listen des Tarifs (auf Wunsch verpflichtend) oder als Unter-Add-on des integrierten Stacks (siehe [Add-ons: Integrierte Add-ons](./addons.md#integrierte-add-ons)). Das Add-on [DNS](./dns-manager.md) funktioniert genauso.

## Der Tab

| Bereich      | Inhalt                                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linke Spalte | **Docker-Ressourcen**: eine nach Art gruppierte Liste (Compose-Projekte, Container, Images, Volumes, Netzwerke) mit mitlaufenden Gruppenüberschriften und Anzahl; eine Suche über alle Gruppen; Aktualisieren-Schaltfläche                                                                                                                                        |
| Details      | Öffnen sich per Klick. **Compose-Projekt**: laufende Container, Dienste, Verzeichnis, Compose-Dateien sowie seine Container, Volumes und Netzwerke. **Container**: Status, Image, Compose-Projekt und -Dienst, Health-Check, Neustarts, Ports, Nutzung, Monitoring, Netzwerke, Volumes, Logs. **Image / Volume / Netzwerk**: Eckdaten und die nutzenden Container |
| Kopieren     | Der Kopf der Details beginnt mit einer Kopier-Schaltfläche für den Bezeichner auf der Docker-CLI (Container-, Projekt-, Volume- oder Netzwerkname; erster Image-Tag)                                                                                                                                                                                              |
| Verweise     | Zugehörige Ressourcen öffnen ihre eigenen Details (z. B. Compose-Projekt → Container, Container → Image oder Volume)                                                                                                                                                                                                                                              |

Compose-Projekte ergeben sich aus den Labels `com.docker.compose.*`, die Docker Compose an Container, Volumes und Netzwerke setzt; auf dem Host ist kein Compose-Plugin nötig.

### Aktionen

| Ressource               | Aktionen                                                                       | Bestätigung                                                    |
| ----------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Container               | Starten (gestoppt), Stoppen (läuft), Neu starten                               | Stoppen und Neu starten fragen nach                            |
| Image, Volume, Netzwerk | Entfernen, wenn unbenutzt (Schaltfläche gesperrt, solange Container es nutzen) | Immer; beim Entfernen eines Volumes gehen seine Daten verloren |

Docker wird nie erzwungen: Es lehnt noch genutzte Ressourcen ab, und seine Meldung wird angezeigt. Die eigenen Netzwerke von Docker (`bridge`, `host`, `none`) lassen sich nicht entfernen. Jede Aktion schreibt einen Audit-Eintrag (`container_manager.<Art>.<Aktion>`) und löst den Webhook `addon.action_performed` aus.

### Docker auf dem Host

Beim Aktivieren des Add-ons stellt Decabill sicher, dass Docker auf dem Host läuft: im Hintergrund wartet es, bis cloud-init fertig ist, und installiert Docker samt Compose-Plugin, falls sie fehlen (dasselbe Installationsskript wie bei den integrierten Stacks). Die Bereitstellung wird dadurch nicht aufgehalten; schlägt die Einrichtung fehl, wird `addon.collection_failed` veröffentlicht. Findet der Tab kein Docker, bietet er **Docker installieren** an; das startet dieselbe Einrichtung und aktualisiert die Liste, bis Docker antwortet.

Die Liste kennzeichnet Netzwerke als **Intern** (Docker-Netzwerke mit `internal` und `none`) oder **Extern**. Container-Logs werden hervorgehoben (Zeitstempel, Log-Level, HTTP-Methoden und Statuscodes, IP-Adressen, Zeichenketten in Anführungszeichen).

### Compose-Projekte

| Aktion            | Ablauf                                                                                                                                                                                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anlegen           | **+** in der Ressourcenliste: Projektname, Compose-Datei und optional `.env`. Die Dateien landen in `/opt/compose/<Name>`; Decabill prüft sie (`docker compose config`), lädt auf Wunsch neue Images und startet mit `up -d`. Abgelehnt, wenn der Name vergeben ist oder der Ordner schon Dateien enthält |
| Bearbeiten        | Stift am Projekt: die Dateien, wie sie auf dem Host liegen. Beim Speichern wird zuerst geprüft (bei Fehlern ändert sich nichts), dann installiert und `up -d --remove-orphans` ausgeführt                                                                                                                 |
| Neu bereitstellen | Wendet die aktuellen Dateien ohne Änderungen erneut an (`up -d --force-recreate`)                                                                                                                                                                                                                         |
| Entfernen         | `docker compose down --remove-orphans`; optional auch die Volumes des Projekts. Hier angelegte Projekte verlieren zusätzlich ihr Verzeichnis `/opt/compose/<Name>`, jeder andere Ordner bleibt. Ein Projekt, das auf dem Server schon entfernt wurde, wird nur vergessen                                  |

Anlegen, Bearbeiten und Neu bereitstellen können zuerst neue Images laden und anonyme Volumes neu erstellen (`--renew-anon-volumes`, deren Daten gehen verloren). Aus mehreren Compose-Dateien gestartete Projekte lassen sich neu bereitstellen und entfernen, aber nicht bearbeiten. Die zuletzt gespeicherte Compose-Datei und `.env` liegen zusätzlich verschlüsselt (AES-256-GCM) in Decabill; sie erscheinen nie in Webhooks oder Audit-Einträgen.

#### Übrig geblieben von einem Add-on

Projekte anderer Add-ons, etwa Anwendungen, sind hier schreibgeschützt. Ist die Anwendung, für die ein Projekt bereitgestellt wurde, auf diesem Server nicht mehr installiert, verwaltet niemand mehr das Projekt, zum Beispiel nachdem ein Backup in einem anderen Service wiederhergestellt wurde. Decabill kennzeichnet es dann als übrig geblieben, und Sie können es wie jedes andere Projekt entfernen. Von selbst wird es nie entfernt, denn es kann mit wiederhergestellten Daten laufen. Ohne seine Volumes bleibt auch der Ordner: Seine `.env` kann die Passwörter der Daten enthalten. Notieren Sie sie, bevor Sie die Anwendung neu installieren.

Als übrig geblieben gilt ein Projekt nur, wenn alle seine Container eine Installation nennen, die es auf diesem Server nicht gibt. Nennt ein Container etwas anderes oder ist das Add-on nicht zu fragen, bleibt das Projekt schreibgeschützt.

### Ressourcenlimits

Limits für CPU, Arbeitsspeicher und Prozesse verhindern, dass ein Container den ganzen Server belegt. Der Tab zeigt sie neben der aktuellen Nutzung und über den Containern, worauf sich die Speicherlimits aller laufenden Container summieren. Ist das mehr, als der Server hat, erscheint eine Warnung.

| Wo                       | Was passiert                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Einzelner Container      | Sofort geändert mit `docker update`, ohne Neustart                                                                                                                     |
| Compose-Projekt          | Je Dienst in das übliche `deploy.resources.limits` der Compose-Datei geschrieben (Kommentare bleiben), dann bereitgestellt; geänderte Dienste werden kurz neu erstellt |
| Stack eines Swarms       | Ebenso, danach wird der Stack erneut bereitgestellt                                                                                                                    |
| Verwaltetes Projekt      | Hier schreibgeschützt; Anwendungen des Stores haben ihre Limits in den Einstellungen des Stores                                                                        |
| Limit aus einer Variable | Wird angezeigt, aber in der Compose-Datei geändert                                                                                                                     |

Ein leeres Feld bedeutet kein Limit. `docker update` kann ein Limit nicht wieder entfernen; „kein Limit“ setzt bei einem laufenden einzelnen Container deshalb alles, was der Server hat, und wird als kein Limit angezeigt.

### Verwaltete Projekte

Projekte, die ein anderes Add-on über die interne Modul-API des Add-ons Container bereitstellt (`CONTAINER_MANAGER_API` aus `@decabill/container-manager-api`: `projects.deployOwned`, `removeOwned`, `listOwned`; `hosts.getOverview` listet die Docker-Netzwerke des Hosts mit ihren Eigentümern), gehören diesem Add-on, z. B. die Installationen des [Application Stores](./application-store.md). Die Projektzeile speichert `owner_module` / `owner_ref`, und der Eigentümer setzt die Labels `io.decabill.owner` / `io.decabill.owner-ref` auf die Services, Volumes und Netzwerke des Projekts.

- Der Tab listet verwaltete Projekte, Container, Volumes und Netzwerke mit Schloss und "Verwaltet von …"; Bearbeiten, Neu bereitstellen und Entfernen des Projekts, Starten / Stoppen / Neustarten seiner Container und das Entfernen seiner Volumes oder Netzwerke sind deaktiviert. Logs, Auslastung und Details bleiben verfügbar.
- Die API lehnt solche Änderungen mit `409` und `code: CONTAINER_MANAGER_OWNED_BY_MODULE` ab (Eigentümer in `owner`). Die Prüfung läuft auch auf dem Host: Aktionen auf einem Container, Volume oder Netzwerk mit Eigentümer-Label werden abgelehnt, bevor Docker aufgerufen wird.
- Hier gespeicherte Compose-Dateien dürfen die Labels `io.decabill.owner` nicht setzen (`400`).
- Netzwerknamen, die mit `decabill-` beginnen, sind in Stacks eines Swarms reserviert, Namen mit `decabill-swarm-` am Anfang auch in Compose-Projekten eines Servers: Sie lassen sich dort weder anlegen noch beitreten (`400`).
- Compose-Dateien dürfen bis zu 128 KiB, 200 Dienste und 1.000 Einträge je Liste haben, `.env`-Dateien bis zu 64 KiB. Das gilt auch für Dateien, die vom Server gelesen werden. Dateien, die über YAML-Referenzen (Anker und Aliase) zu viel wiederholen oder deren Lesen länger als eine Sekunde dauert, werden als zu komplex abgelehnt.
- Ein Projekt, das im erweiterten Modus des Stores aus einer Vorlage entsteht, ist ein normales Projekt; `origin` (`application-store:<app>@<version>`) hält nur zur Information fest, woher es stammt.
- Das Add-on [Backups](./backups.md) nutzt die Bestandsliste dieses Add-ons, um Compose-Projekte und Volumes in seinen Backup-Plänen anzubieten. Das Wiederherstellen eines Projekts ersetzt seinen Ordner und seine Volumes und startet es wieder; hier bleibt es ein normales Projekt. Für Stacks siehe [Server in einem Docker-Swarm](./backups.md#server-in-einem-docker-swarm).

## Swarms

Ein Swarm verteilt die Container seiner Stacks auf mehrere Server eines Kunden. Dafür ist zusätzlich das Add-on [Interconnect](./interconnect.md) nötig: Die Server sprechen über ein Interconnect-Netzwerk miteinander. Die Seite **Swarms** (Dashboard, Tab **Module**; Administratoren finden sie unter **Administration → Erweiterungen** mit den Swarms aller Kunden) erscheint, sobald ein Tarif beide Add-ons anbietet oder der Kunde sie hat.

### Erst festlegen, später starten

Ein Swarm lässt sich festlegen, bevor es einen Server dafür gibt: Name, Netzwerk, geplante Server mit ihren Rollen und Stacks. Solange er **geplant** ist, ändert sich auf keinem Server etwas. Er startet von selbst, sobald zwei zugeordnete Server bereit sind und einer davon Manager ist; danach werden vorbereitete Stacks bereitgestellt. Ein Server ist bereit, wenn der Service aktiv ist, die Add-ons Container und Interconnect laufen und er Mitglied des Netzwerks ist. Ist er das noch nicht, nimmt Decabill ihn auf. Bis dahin wartet der Server und zeigt, was fehlt.

Das Netzwerk eines Swarms steht fest. Ein Server kann nur in einem Swarm sein, alle Server gehören demselben Kunden, und externe Geräte oder Server verbundener fremder Netzwerke können nicht beitreten.

### Die Seite

| Tab         | Inhalt                                                                                                                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Server**  | Rolle, Verfügbarkeit, Container und Zustand jedes Servers; Server hinzufügen, Rolle ändern, leeren, wieder Container annehmen lassen, verlassen, ohne den Server entfernen                          |
| **Stacks**  | Compose-Dateien, die im Swarm laufen, im selben Editor wie Compose-Projekte; bearbeiten, Limits, erneut bereitstellen, entfernen. Optionen, die Swarms ignorieren, erscheinen als Hinweise          |
| **Dienste** | Was läuft: Container je Dienst, Image, Ports; ein Klick zeigt, auf welchen Servern. Skalieren, neu starten und Protokolle. Beim erneuten Bereitstellen gilt wieder die Anzahl aus der Compose-Datei |
| **Volumes** | Lokale Daten der Stacks: ihr Server, ihr Zustand und worauf sie warten. Festlegen, womit ein Volume startet, oder es umziehen (siehe [Dienste mit lokalen Daten](#dienste-mit-lokalen-daten))       |
| **Verlauf** | Jede Änderung mit Ergebnis und wer sie vorgenommen hat                                                                                                                                              |

**Auflösen** entfernt alle Stacks und lässt jeden Server austreten. Volumes bleiben auf den Servern.

Der Tab des Service hat eine Gruppe **Swarm** mit denselben Aktionen für einen Server: einen Swarm mit ihm als erstem Manager anlegen, einem beitreten, oder Rolle und Zustand sehen, die Rolle ändern, leeren und verlassen. Container eines Swarms stehen dort mit ihrem Dienst; gestartet, gestoppt und begrenzt werden sie über den Swarm, nicht auf dem Server.

### Dienste mit lokalen Daten

Ein Dienst mit lokalen Daten startet immer nur dort, wo seine Daten liegen. Ist sein Server ausgefallen, geleert, ersetzt oder ausgetreten, bleibt der Dienst mit einem Grund gestoppt, statt auf einem anderen Server leer zu starten.

Lokale Daten sind benannte Volumes mit dem lokalen Treiber, beschreibbare Ordner des Servers und Volumes, die ein Image mit `VOLUME` festlegt. Volumes auf NFS, CIFS, Ceph oder GlusterFS gelten als gemeinsamer Speicher, `tmpfs`, Configs, Secrets und Systempfade wie `docker.sock` nicht als Daten. Unbekanntes wird als lokal behandelt.

Das macht Decabill für so einen Dienst, bei jeder Bereitstellung und ohne Möglichkeit zum Abschalten:

- **Bindung**: Jedes Volume gehört zu einem Server. Decabill schlägt einen vor, der zu Ihren Placement-Regeln passt; vor dem Speichern können Sie einen anderen wählen. Volumes, die ein Dienst zusammen nutzt, liegen auf demselben Server. Eine Regel, die den Server ausschließt, wird abgelehnt. Die Bindung steht nur in der bereitgestellten Kopie; Ihre Compose-Datei bleibt, wie Sie sie geschrieben haben. Der Stack zeigt, wo jedes Volume liegt und warum.
- **Nur ein Container**: Mehr als eine Replik wird abgelehnt, und bei einer Aktualisierung stoppt der alte Container, bevor der neue startet, auch wenn in der Datei `start-first` steht. Ohne eigenen Wert hat der Dienst zwei Minuten zum Stoppen; auf Werte unter 30 Sekunden weist Decabill hin.
- **Volumes aus Images**: Docker gibt ihnen bei jedem Start ein neues, leeres Volume. Decabill liest das Image bei jeder Bereitstellung und gibt ihnen einen Namen und einen Server. Bringt eine neue Version eines Images eines mit, oder wird ein Dienst von früher übernommen, sucht Decabill zuerst nach den Daten des laufenden Containers und bietet sie an. Damit Docker so ein Volume nicht zusammen mit seinem Container löscht, hält Decabill es mit einem gestoppten Container namens `decabill-keep-<volume>` fest. Er wird entfernt, sobald die Daten kopiert und geprüft sind, und bleibt, wenn Sie leer starten. Führen Sie bis dahin auf diesem Server nicht `docker container prune` und danach `docker volume prune` aus: Zusammen löschen sie die Daten. Für eine Kopie ohne Änderungen dazwischen skalieren Sie den Dienst zuerst auf 0.
- **Globale Dienste** halten auf jedem Server eigene Daten. Das muss bestätigt werden.
- **Sperre auf dem Server**: Die Daten liegen in `/var/lib/decabill/volumes/<id>`. Ein kleines Programm dort (`decabill-swarm-volumes.service`) gibt ein Volume erst nach einer Prüfung frei. Ist der Ordner weg oder geleert, kann Docker den Dienst nicht starten, auch wenn Decabill nicht erreichbar ist. Neue Volumes beginnen weiterhin mit den Dateien des Images.

**Bindung bedeutet Ausfallzeit**: Solange der Server nicht läuft, läuft auch der Dienst nicht. Hochverfügbarkeit braucht eine Datenbank, die ihre Daten repliziert (ein Dienst je Server, jeder mit eigenem Volume), oder gemeinsamen Speicher.

#### Der Tab Volumes

| Zustand                       | Was er bedeutet und was zu tun ist                                                                                                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wartet auf seinen Server**  | Der Server ist ausgefallen, geleert oder nicht im Swarm. Der Dienst startet von selbst, wenn er zurück ist. Auch eine laufende Wiederherstellung hält ihn gestoppt                                                                                             |
| **Braucht eine Entscheidung** | Es wurden Daten eines früheren Volumes gefunden oder behalten, auch unter anderem Namen, oder ein Server ließ sich nicht durchsuchen. Übernehmen (Kopie, das Original bleibt) oder leer starten                                                                |
| **Daten fehlen**              | Der Ordner ist weg oder wurde geleert. Aus [Backups](./backups.md) wiederherstellen, dann startet der Dienst von selbst. Oder den leeren Start bestätigen                                                                                                      |
| **Daten sind veraltet**       | Die Daten sind älter als die zuvor vorhandenen, etwa nach einem zurückgespielten Snapshot des Servers. Ein neueres Backup wiederherstellen oder die älteren Daten bestätigen                                                                                   |
| **Fehlgeschlagen**            | Der Grund steht dabei, etwa ein Pfad, den es auf dem Server nicht gibt, ein anderes Docker-Volume oder ein von Hand bereitgestellter Stack mit demselben Namen (Decabill ändert und entfernt diesen Stack nicht) oder frühere Daten, die noch in Gebrauch sind |

**Daten übernehmen, die noch in Gebrauch sind**: Solange ein Container die Daten nutzt, wird nichts kopiert, zum Beispiel der eines von Hand bereitgestellten Stacks. Stoppen Sie zuerst den alten Dienst (auf 0 skalieren) und wählen Sie die Daten dann erneut.

Ein Stack, dessen Volume wartet, fehlt, veraltet ist oder gerade umzieht, steht mit dem Grund auf **Wartet auf seine Daten**, auch wenn er vorher bereitgestellt war.

**Ein gewollter leerer Start** braucht immer eine Bestätigung: **Daten wählen → Leer starten** im Menü des Volumes. Wurden die Server bis dahin nicht nach früheren Daten durchsucht, passiert das zuerst, und gefundene Daten führen erneut zu einer Frage.

Server, die nicht antworten, lassen sich nicht durchsuchen. Decabill nennt sie in der Frage, in den Details des Volumes und im Stack: Auch dort können Daten liegen, auch neuere. Entscheiden Sie trotzdem, gilt Ihre Antwort für genau diese Server. Ist einer vor dem ersten Start zurück, wird er doch noch durchsucht, und Daten dort führen erneut zu einer Frage. Nach dem ersten Start werden Daten, die dort auftauchen, nicht mehr angeboten; sie bleiben auf dem Server.

Die Antwort gilt nur für das, was angezeigt wurde: Wartet das Volume inzwischen auf etwas anderes, passiert nichts, und Decabill zeigt den aktuellen Zustand. Die Details eines Volumes zeigen, wann es zuletzt wiederhergestellt wurde und wie alt das Backup ist.

Bekommt ein Volume, ein Dienst oder ein Stack einen anderen Namen, bleiben die Daten. Decabill fragt, ob das neue Volume damit weitermacht. Auch behaltene Daten, mit denen das Volume nicht weitermachen kann, etwa weil es jetzt ein Ordner des Servers ist, werden genannt, und der leere Start braucht Ihre Bestätigung. Ein Fall wird nicht erkannt: Sie entfernen einen Stack und legen ihn mit einem anderen Namen für den Stack und für das Volume neu an. Dann verbindet die beiden nichts, und das neue Volume startet leer. Die alten Daten bleiben in der Liste.

**Container stoppen zuerst**: Geht ein Volume an einen anderen Dienst oder Stack, startet der neue Container erst, wenn der letzte gestoppt ist, der die Daten nutzt. Bis dahin wartet der Stack und zeigt das an. Nach 5 Minuten meldet Decabill es und wartet weiter; von selbst geht es nie weiter. Stoppen Sie den Container auf dem Server, wenn er nicht endet. Dasselbe gilt, wenn ein Stack entfernt und gleich danach neu angelegt wird. Zwei Stacks, die ihre Volumes in einem Schritt tauschen, warten aufeinander: Entfernen Sie zuerst einen davon. Gibt ein Dienst ein Volume an einen anderen desselben Stacks ab und braucht länger als 180 Sekunden zum Stoppen, endet die Bereitstellung als fehlgeschlagen und die Dienste bleiben gestoppt, ihre Daten sind unverändert: Stellen Sie den Stack erneut bereit.

**Ein Dienst, der aufgegeben hat**: Mit `max_attempts` in der Compose-Datei versucht Swarm es nach so vielen Fehlschlägen nicht mehr, auch wenn der Dienst nur auf seine Daten gewartet hat. Der Stack nennt solche Dienste, obwohl ihr Volume bereit ist. Stellen Sie den Stack erneut bereit, um sie zu starten.

Einen Server leeren, austreten lassen oder entfernen, den Swarm auflösen und manche Rollenwechsel stoppen Dienste mit lokalen Daten. Decabill listet sie auf und fragt vorher; die API antwortet mit `409` und `CONTAINER_SWARM_LOCAL_DATA`, der Liste und einem Wert für `confirm`. Dieser Wert steht für genau diese Änderung und diese Liste: Bei einer anderen Änderung, oder wenn inzwischen andere betroffen sind, kommt die Frage erneut.

#### Lokale Daten auf einen anderen Server umziehen

Zwischen Servern werden keine Daten übertragen. Der Weg führt über [Backups](./backups.md#einen-swarm-dienst-auf-einen-anderen-server-umziehen): die Dienste auf 0 skalieren, ein Backup erstellen, es als Volume auf dem neuen Server wiederherstellen und dann im Tab **Volumes** **Auf anderen Server umziehen** wählen. Zusammengehörige Volumes ziehen gemeinsam um. Solange die Daten nicht auf dem neuen Server wiederhergestellt wurden, wird der Umzug abgelehnt. Vor dem Umzug zeigt Decabill, wann die Daten wiederhergestellt wurden und wie alt das Backup ist, und fragt nach einer Bestätigung. Sagt das Backup nicht, wie alt es ist, steht dort nur die Zeit der Wiederherstellung.

Antwortet der alte Server nicht, schalten Sie ihn zuerst aus und bestätigen Sie das. Damit stoppt auch alles andere auf ihm; Decabill nimmt Ihnen das nicht ab. Kommt er zurück, wird sein Container sofort gestoppt. Sein Volume bleibt dort, wird als veraltet markiert und startet nie wieder. Das geht auch, während eine frühere Entscheidung über das Volume auf diesen Server wartet: Der Umzug ersetzt sie.

**Umzug abbrechen** im Zeilenmenü beendet einen Umzug, der noch nicht fertig ist, etwa weil der neue Server weg ist. Die Daten bleiben auf dem alten Server, und die Dienste starten wieder dort. Sind die Daten auf dem alten Server schon gesperrt, geht das nicht mehr: Wählen Sie stattdessen einen anderen Server.

Was auf dem neuen Server wiederhergestellt wurde, bleibt dort, egal ob der Umzug abgebrochen wird oder auf einen anderen Server geht. Es ist gesperrt, steht als veraltete Kopie beim Volume, und **Daten löschen** entfernt es. Für einen neuen Versuch stellen Sie das Volume dort noch einmal wieder her. Zwei Kopien stehen nicht in der Liste: eine, die von einem Umzug übrig ist, der vor dieser Version abgebrochen wurde, und eine, die ohne einen Umzug auf einem Server wiederhergestellt wurde. Löschen Sie deren Ordner selbst auf dem Server, nachdem Sie geprüft haben, dass **Volumes** diesen Server nicht für das Volume nennt: `/var/lib/decabill/volumes/<id>`, der Ordner steht in den Details des Volumes.

#### Grenzen des Schutzes

- Nur teilweise gelöschte oder beschädigte Daten fallen nicht auf. Ein Volume gilt als gefüllt, sobald irgendetwas darin liegt.
- Eine Anwendung, die ihren eigenen Ordner leert, braucht für den nächsten Start eine Bestätigung.
- Der Server prüft etwa alle 2 Sekunden. Ein Ordner, der innerhalb dieser Zeit vor dem Start eines Containers gelöscht oder geleert wird, oder während der Container läuft, der ihn nutzt, fällt erst danach auf. Dasselbe gilt, wenn ein zweiter Dienst ein Volume mitnutzt, das schon in Gebrauch ist.
- Ein Server, der mit einem älteren Snapshot zurückkommt, weiß das selbst nicht. Decabill vergleicht die Daten, wenn es wieder nach dem Server sieht, meist innerhalb von ein bis zwei Minuten, und stoppt den Dienst. In dieser Zeit, oder länger, solange Decabill nicht erreichbar ist, kann der Dienst mit den alten Daten laufen.
- Ein Dienst, dessen Server ausgefallen ist, lässt seinen Stack warten: Änderungen an anderen Diensten des Stacks, auch an solchen ohne lokale Daten, werden erst bereitgestellt, wenn der Server zurück ist.
- Images ohne Digest werden auf einem Manager gelesen. Hat ein Server unter demselben Tag eine andere Version des Images, fällt ein `VOLUME`, das nur diese Version hat, erst später auf.
- Wer Root-Zugriff auf einen Server hat, kann die Sperre entfernen. Ein von Hand angelegtes Docker-Volume mit dem Namen eines Volumes von Decabill fällt erst auf, wenn der Dienst darauf startet; er wird dann sofort gestoppt.
- Volumes anderer Treiber werden gebunden, ihre Daten kann Decabill aber nicht prüfen.
- Von Hand bereitgestellte Dienste sind nicht geschützt. Der Tab **Dienste** nennt sie.
- Nach früheren Daten wird nur auf Servern gesucht, die im Swarm sind.
- Ein Swarm kann 200 Volumes gleichzeitig nutzen und insgesamt 1.000 behalten. Ein Image darf bis zu 50 festlegen.

#### Behaltene Volumes löschen

Volumes, die niemand mehr nutzt, bleiben erhalten und stehen ohne Dienste in der Liste. **Daten löschen** im Zeilenmenü löscht sie endgültig, auf jedem Server mit einer Kopie. Vorher nennt ein Dialog das Volume, seine Server und die letzte Nutzung. Von einem genutzten Volume lassen sich nur die veralteten Daten auf seinen früheren Servern löschen, und nur solange der Server mit den genutzten Daten antwortet und sie hat: Sonst könnte es die letzte Kopie sein.

- Nichts wird gelöscht, solange ein Stack, ein Dienst oder ein Container die Daten nutzt, auch ein gestoppter, von Hand gestarteter Container und einer, der den Ordner des Volumes über seinen Pfad einbindet, oder während sie umziehen, kopiert oder wiederhergestellt werden. Dasselbe gilt, solange auf dem Server irgendein Backup oder eine Wiederherstellung läuft.
- Ein Container, der einen Ordner darüber einbindet, zum Beispiel `/` zur Überwachung, verhindert das Löschen nicht und verliert diese Dateien. Dasselbe gilt für einen Container, der die Daten über eine von Hand auf dem Server angelegte Einbindung erreicht (`mount --bind` oder ein Overlay-Volume).
- Antwortet ein Server nicht, bleibt der Eintrag, und nichts wird als gelöscht gemeldet. Nur bei einem Volume, das nie gestartet ist, verschwindet der Eintrag trotzdem, auch wenn der Server gesperrt ist; eine unfertige Kopie kann dann im Ordner auf diesem Server bleiben, und der Dialog nennt beide. Bricht die Verbindung während des Löschens ab, sagt Decabill, dass die Daten weg sein können; der Zustand des Volumes zeigt es danach. Ist der Service des Servers gesperrt, kann nur ein Administrator löschen. Wurde der Server selbst nach dem Ende seines Service gelöscht, sind seine Daten mit ihm weg: Der Dialog sagt das, und nur der Eintrag verschwindet.
- Gelöscht wird nur der eigene Ordner von Decabill. Ihre eigenen Ordner und Volumes anderer Treiber bleiben; nur der Eintrag verschwindet. Auch das Original übernommener Daten bleibt auf dem Server.
- Ein sehr großer Ordner wird im Hintergrund gelöscht. Der Eintrag zeigt das an und verschwindet von selbst, wenn alles weg ist. Antwortet der Server zwischendurch nicht, geht es weiter, sobald er zurück ist.
- Docker kann das leere Volume noch anzeigen, bis die beendeten Container des Dienstes weg sind.

Löschen Sie die Daten, bevor Sie einen Swarm auflösen: Seine Einträge verschwinden mit ihm, und die Daten bleiben auf den Servern in `/var/lib/decabill/volumes`.

### Manager

Manager steuern den Swarm. Empfohlen sind einer, drei oder fünf; eine gerade Anzahl verkraftet nicht mehr Ausfälle als einer weniger. Decabill warnt, wenn ein weiterer Ausfall die Mehrheit kosten würde. Der letzte Manager kann nicht austreten, solange andere Server übrig sind. Ein Swarm darf auf einen Server schrumpfen.

Ein Manager, der zum Worker wird, zeigt **noch Manager**, bis Docker ihm die Stimme genommen und der Server seinen Manager beendet hat, meist innerhalb von zehn Sekunden. Schalten Sie den Server vorher nicht aus. Fällt er in diesem Moment trotzdem aus, behält Decabill ihn als Manager, bis er zurück ist, und wiederholt die Änderung dann. Manager wechseln nacheinander, und Decabill lehnt eine Änderung ab, nach der die anderen keine Mehrheit hätten, zum Beispiel solange einer von ihnen ausgefallen ist.

### Swarm wiederherstellen

Wenn kein Manager antwortet oder die Manager ihre Mehrheit verloren haben, ist der Swarm **Nicht erreichbar**. Die Seite nennt, was davon zutrifft. Container laufen weiter, aber es lässt sich nichts ändern, und ausgefallene Container starten nicht auf einem anderen Server.

1. **Starten Sie die fehlenden Manager**, wenn das möglich ist. Sobald eine Mehrheit antwortet, arbeitet der Swarm ohne Verlust weiter.
2. Sind sie endgültig verloren, wählen Sie **Swarm wiederherstellen**. Decabill fragt alle Server und bietet die Manager an, die noch antworten. Solange die Manager eine Mehrheit haben oder genug von ihnen antworten, wird es abgelehnt, und Decabill tut es nie von selbst.

Was eine Wiederherstellung bedeutet:

- Der gewählte Manager wird zum einzigen (`docker swarm init --force-new-cluster`). Änderungen, die er vor dem Ausfall der anderen nicht erhalten hat, können fehlen. Decabill stellt alle Stacks so neu bereit, wie sie gespeichert sind; eine mit **Skalieren** geänderte Anzahl an Containern kehrt daher zum Wert der Datei zurück.
- Docker auf dem gewählten Server startet einmal neu und damit alle seine Container, auch die außerhalb des Swarms. Sie sind einige Sekunden bis etwa eine Minute aus und starten dann wieder, unabhängig von ihrer Neustart-Regel; nur mit `--rm` gestartete Container sind danach weg. Ohne diesen Neustart könnten die anderen Server nicht erreichen, was auf diesem weitergelaufen ist, zum Beispiel Web-Gateways und veröffentlichte Ports. Container auf anderen Servern, die an geblieben sind, laufen weiter. Volumes, Secrets, Netzwerke und die Zuordnung lokaler Daten bleiben. Ein Dienst, dessen Daten auf einem verlorenen Server liegen, wartet auf diesen Server und startet nie leer.
- Die Manager, die nicht geantwortet haben, treten wieder bei, sobald sie zurück sind. Docker lässt sie ihren alten Stand von selbst aufgeben; geschieht das nicht innerhalb von etwa einer halben Minute, lässt Decabill sie austreten und wieder beitreten. Bis sie den wiederhergestellten Swarm erreicht haben, können mehrere von ihnen zusammen als eigener Swarm weiterarbeiten. Stellen Sie daher sicher, dass sie ausgeschaltet und nicht nur vom Netzwerk getrennt sind. **Ohne den Server entfernen** gibt es für sie nicht: Der wiederhergestellte Swarm würde sie abweisen, und sie würden es nicht bemerken. Nur für einen Server, der gelöscht oder neu installiert wurde, wählen Sie **Früheren Manager entfernen** und bestätigen es.
- Fällt der gewählte Server während der Wiederherstellung aus, macht Decabill weiter, sobald er zurück ist, oder Sie wählen einen anderen Manager. Nach etwa zehn Minuten beendet Decabill die Wiederherstellung, und Sie können sie neu starten. Sie endet auch, sobald die anderen Manager wieder eine Mehrheit haben; der gewählte Server tritt ihnen dann wieder bei.
- Die Wiederherstellung dauert meist ein bis zwei Minuten. Sie endet, sobald die Server, die antworten, den neuen Swarm gefunden haben; darauf wartet Decabill bis zu anderthalb Minuten. Danach arbeitet der Swarm. Solange ein früherer Manager fehlt, sagt die Seite das.
- Machen Sie danach wieder andere Server zu Managern, bis Sie drei haben.

### Austritt und Ausfälle

Ein austretender Server wird zuerst geleert, sodass seine Container umziehen, und dann aus dem Swarm genommen. Bei der Kündigung eines Service passiert dasselbe, bevor der Server gelöscht wird. Ein Server, der nie zurückkommt, kann ohne seine Mitwirkung entfernt werden; er behält dann seinen Teil des Swarms. Beitrittstokens werden nur beim Beitritt gelesen, nie gespeichert oder protokolliert und nach dem Entfernen eines Servers erneuert.

### Gut zu wissen

- Veröffentlichte Ports sind auf **jedem** Server des Swarms erreichbar (Routing Mesh), und Docker öffnet sie an der Firewall des Servers vorbei. Die Stacks eines Swarms können zusammen höchstens 500 Ports veröffentlichen.
- Das gilt für IPv4. Das Netzwerk, das Docker für veröffentlichte Ports nutzt, hat kein IPv6: Verbindungen zu einer öffentlichen IPv6-Adresse nimmt stattdessen ein Programm auf dem Server an, daher gilt für sie die Firewall des Servers. Geben Sie den Port dort frei, wenn er über IPv6 gebraucht wird, oder veröffentlichen Sie im DNS nur IPv4-Adressen.
- [IDS / IPS](./network-manager.md#ids-ips) sperrt eine Adresse je Server: Auf einem Server gesperrt, erreicht sie einen veröffentlichten Port weiter über die anderen.
- Jeder Swarm hat das Netzwerk `swarm-shared`. Darüber erreichen sich Stacks, wenn ihre Compose-Datei es als externes Netzwerk nutzt.
- Variablen in der `.env`-Datei eines Stacks dürfen nicht mit `_dcb_` oder `_DCB_` beginnen; diese Namen nutzt Decabill selbst.
- Anwendungen des [Application Store](./application-store.md#anwendungen-in-swarms) können in einem Swarm laufen. Ihre Stacks sind hier schreibgeschützt; ihre Volumes werden hier wie alle anderen gezeigt und entschieden.
- Ein Swarm, der auf einem Server außerhalb von Decabill eingerichtet wurde, wird erkannt und nie verändert. So ein Server kann nicht beitreten.
- Swarms funktionieren nicht mit dem nftables-Backend der Docker-Firewall und nicht mit Live Restore; solche Server warten mit diesem Grund.

### Auf den Servern

- Der Swarm nutzt die Interconnect-Adressen der Server. Die Ports 2377/tcp, 7946/tcp+udp und 4789/udp werden beim Add-on Netzwerk belegt und zwischen den Servern des Swarms geöffnet; sperrt das Netzwerk Verkehr standardmäßig, zeigt seine Richtlinie sie als feste Einträge. Für alle anderen, auch für per Peering verbundene Netzwerke und andere Netzwerke desselben Servers, sind diese Ports geschlossen; 4789/udp wird außerdem auf allen Schnittstellen außerhalb von Interconnect verworfen. Ein Server tritt erst bei, wenn seine Interconnect-Regeln für diese Ports aktiv sind; bis dahin zeigt er an, dass er darauf wartet.
- Jeder Swarm bekommt ein freies `/16` für seine Netzwerke, geprüft gegen den Interconnect-Adressbereich, angekündigte Subnetze, Docker-Netzwerke und Routen seiner Server. `docker_gwbridge` und die Overlay-Netzwerke bekommen eine MTU, die zur Interconnect-Verbindung passt.
- Der Job `reconcile-swarms` setzt unterbrochene Schritte nach einem Neustart fort und vergleicht den Swarm mit dem, was festgelegt ist.
- Solange ein Server in einem Swarm ist, lassen sich seine Add-ons Container und Interconnect nicht entfernen (409), und er kann das Netzwerk nicht verlassen (409 `INTERCONNECT_IN_USE`).

## REST-API

Voraussetzung ist ein **aktives** Abonnement-Add-on mit `moduleKey: container-manager` sowie eine erreichbare öffentliche IP und der private SSH-Schlüssel der Position.

| Zielgruppe | Methode | Pfad (`/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…`)        | Scope                 |
| ---------- | ------- | ---------------------------------------------------------------------------------- | --------------------- |
| Kunde      | GET     | `resources`                                                                        | `subscriptions:read`  |
| Kunde      | GET     | `containers`                                                                       | `subscriptions:read`  |
| Kunde      | GET     | `containers/{containerId}/stats-history?range=`                                    | `subscriptions:read`  |
| Kunde      | GET     | `containers/{containerId}/logs?tail=`                                              | `subscriptions:read`  |
| Kunde      | POST    | `containers/{containerId}/{start\|stop\|restart}`                                  | `subscriptions:write` |
| Kunde      | DELETE  | `{images\|volumes\|networks}/{resourceId}`                                         | `subscriptions:write` |
| Kunde      | GET     | `compose/{name}` (Compose-Datei und `.env`)                                        | `subscriptions:write` |
| Kunde      | POST    | `compose` (anlegen)                                                                | `subscriptions:write` |
| Kunde      | PUT     | `compose/{name}` (bearbeiten)                                                      | `subscriptions:write` |
| Kunde      | POST    | `compose/{name}/redeploy`                                                          | `subscriptions:write` |
| Kunde      | DELETE  | `compose/{name}?volumes=`                                                          | `subscriptions:write` |
| Kunde      | POST    | `docker/install` (Docker-Einrichtung im Hintergrund, 202)                          | `subscriptions:write` |
| Kunde      | GET     | `swarm` (Swarm dieses Servers)                                                     | `subscriptions:read`  |
| Kunde      | PUT     | `containers/{containerId}/limits`                                                  | `subscriptions:write` |
| Kunde      | GET     | `compose/{name}/limits`                                                            | `subscriptions:read`  |
| Kunde      | PUT     | `compose/{name}/limits`                                                            | `subscriptions:write` |
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…` | `subscriptions:admin` |

Swarms haben eigene Routen unter `/contributor/addon/container-manager/swarms` (Administratoren: `/admin/billing/contributor/addon/container-manager/swarms`, mit `userId` als Filter):

| Methode          | Pfad                                                          | Scope                                            |
| ---------------- | ------------------------------------------------------------- | ------------------------------------------------ |
| GET, POST        | `/`                                                           | `subscriptions:read`, `subscriptions:write`      |
| GET              | `/options` (wählbare Netzwerke und Server)                    | `subscriptions:read`                             |
| GET, PATCH       | `/{swarmId}`                                                  | `subscriptions:read`, `subscriptions:write`      |
| DELETE           | `/{swarmId}?force=&confirm=` (auflösen, 202)                  | `subscriptions:write`                            |
| POST             | `/{swarmId}/retry`                                            | `subscriptions:write`                            |
| GET, POST        | `/{swarmId}/recovery` (prüfen, mit einem Manager neu starten) | `subscriptions:read`, `subscriptions:write`      |
| GET              | `/{swarmId}/history`                                          | `subscriptions:read`                             |
| POST             | `/{swarmId}/nodes`                                            | `subscriptions:write`                            |
| PATCH, DELETE    | `/{swarmId}/nodes/{nodeId}` (`?force=&confirm=`)              | `subscriptions:write`                            |
| POST             | `/{swarmId}/stacks`                                           | `subscriptions:write`                            |
| POST             | `/{swarmId}/stacks/preview` (lokale Daten, ohne zu speichern) | `subscriptions:write`                            |
| GET, PUT, DELETE | `/{swarmId}/stacks/{stackId}`                                 | `subscriptions:write` (Dateien mit Geheimnissen) |
| PUT              | `/{swarmId}/stacks/{stackId}/limits`                          | `subscriptions:write`                            |
| POST             | `/{swarmId}/stacks/{stackId}/redeploy`                        | `subscriptions:write`                            |
| GET              | `/{swarmId}/volumes`                                          | `subscriptions:read`                             |
| POST             | `/{swarmId}/volumes/{volumeId}/decision`, `…/move`            | `subscriptions:write`                            |
| DELETE           | `/{swarmId}/volumes/{volumeId}`                               | `subscriptions:write`                            |
| GET              | `/{swarmId}/services`                                         | `subscriptions:read`                             |
| POST             | `/{swarmId}/services/{serviceId}/scale`, `…/restart`          | `subscriptions:write`                            |
| GET              | `/{swarmId}/services/{serviceId}/logs?tail=`                  | `subscriptions:read`                             |

`GET resources` liefert `composeProjects`, `containers` (mit aktueller Nutzung, Image-ID, Compose-Projekt und -Dienst, Health-Check, Neustarts, Netzwerken, Ports und Mounts), `images` (Tags, Größe, Container), `volumes` (Treiber, Mount-Punkt, Compose-Projekt, Container) und `networks` (Treiber, Scope, Subnetze, Gateways, Compose-Projekt, Container), erfasst mit einem SSH-Befehl. Ein Host ohne Docker beantwortet `GET resources` mit `409` und `code: DOCKER_NOT_INSTALLED` (`installing`, solange eine Einrichtung läuft); ein gestoppter Docker-Daemon antwortet mit `409` und `code: DOCKER_NOT_RUNNING` (nie mit einer leeren Liste). Aktionen liefern `{ action, resourceType, resourceId, performedAt }`; lehnt Docker ab, antwortet die API mit `409` und der Meldung von Docker.

Die Positionsdetails enthalten `addonSummaries['container-manager']` (`containerCount`, `healthyCount`, `lastCollectedAt`) aus der letzten erfolgreichen Erfassung durch den **Worker** (`billing_container_stats_summaries`), über den allgemeinen Hook `getServiceSummary`. Bis zum ersten Lauf von collect-stats bleiben die Zähler bei `0`.

## Regelmäßige Erfassung

Messwerte für die Diagramme werden **nicht** beim Öffnen des Tabs oder des stats-history-Endpoints erfasst. Stattdessen läuft der eingebaute Contributor-Job `collect-stats` des Add-on-Moduls `container-manager` auf dem BullMQ-Worker von Billing:

| Baustein              | Details                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Dispatcher            | Der wiederkehrende `contributor-collect.coordinator` verteilt pro Mandant auf `contributor-collect.unit`                                               |
| Coordinator-Intervall | `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` (Standard `30000`)                                                                                              |
| Deaktivieren          | `BILLING_CONTRIBUTOR_COLLECT_ENABLED=false`                                                                                                            |
| Job-Intervall         | `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL` (Standard `60000`, begrenzt auf 15 s bis 24 h)                                                            |
| SSH-Parallelität      | `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY` (Standard `3`)                                                                                         |
| Persistenz            | `billing_container_stats_samples` (aufbewahrt `BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS`, Standard `30`) und `billing_container_stats_summaries` |

Die drei Einstellungen deklariert das Add-on-Modul; sie stehen unter **Administration → Einstellungen → Add-ons → Container**.

Voraussetzungen (im Zweifel abgelehnt): aktiver Abonnementstatus, `provisioningStatus === active`, Provider-Referenz, literale öffentliche IPv4/IPv6, SSH-Schlüssel und ein **aktives** Modul-Add-on `container-manager`. Benutzerdefinierte script-Hosts werden nur einbezogen, wenn dieses Add-on im Abonnement enthalten ist.

`GET .../stats-history` liest zwischengespeicherte Messwerte. Ohne `range` liefert es die letzten 60 Messwerte; mit `range=1h|24h|7d|30d` Mittelwerte (CPU, Arbeitsspeicher) und Maxima (Zähler) in Intervallen von `max(60 s, Zeitfenster / 180)`. Die Containerdetails fragen es etwa alle 30 s ab und zeigen es im Bereich **Monitoring** mit derselben Auswahl 1 Stunde / 24 Stunden / 7 Tage / 30 Tage wie der Tab Details (Standard 1 Stunde).

Server, die nicht antworten, halten die anderen nicht auf: Die Jobs von Container und vom Application Store arbeiten an bis zu acht Servern oder Swarms gleichzeitig (dieser Job an der oben eingestellten Anzahl), auf demselben Server nacheinander. Einen Server, der nicht geantwortet hat, fragen Jobs nach einer, nach zwei und dann alle fünf Minuten erneut, oder sobald sein Swarm ihn wieder sieht. Was Sie selbst anfordern, fragt den Server immer.

## Erfassung per SSH

REST-Aufrufe laufen als `root` auf Port 22 mit dem SSH-Schlüssel der Bereitstellung und der zwischengespeicherten öffentlichen IP der Position:

1. Warten, bis der Host erreichbar ist
2. Docker-CLI ausführen: `docker ps`, `docker inspect` (Container, Volumes, Netzwerke), `docker stats --no-stream`, `docker image ls`, `docker logs --timestamps --tail`; Aktionen führen `docker start|stop|restart <id>` und `docker image|volume|network rm <id>` aus (nie `--force`)
3. NDJSON / JSON / Logtext in DTOs umwandeln; die Log-Nutzlast für die Oberfläche begrenzen
4. Schlägt die Erfassung fehl, einen allgemeinen Fehler zurückgeben und `addon.collection_failed` veröffentlichen

Der Worker-Pfad collect-stats nutzt dasselbe Parsen von `ps` und `stats --no-stream`, schreibt Messwerte und veröffentlicht bei SSH-Fehlern denselben Webhook. Skriptausgaben und private Schlüssel erscheinen nie in Webhook-Nutzlasten oder Meldungen für Kunden.

## Node-Agent

Hat der Service einen verbundenen [Node-Agent](./node-agent.md), laufen alle Container-Befehle (Listen, Logs, Compose-Dateien, Aktionen, Docker-Einrichtung) über dessen Ende-zu-Ende verschlüsselte Verbindung statt über SSH; der Server braucht dann keinen eingehenden SSH-Zugang. Ohne verbundenen Agent nutzen die Befehle wie beschrieben SSH.

## Sicherheit

- Kundenrouten setzen voraus, dass das Abonnement dem Kunden gehört; sonst 404 (keine Preisgabe der Existenz)
- Der Zugriff setzt dieselben aktiven Abonnementstatus wie die Servicedetails und eine aktive, bereitgestellte Position voraus
- Admin-Routen erfordern ADMIN und `subscriptions:admin`; Eigentümerschaft ist nicht nötig
- Kundenrouten antworten mit 403, solange der Service [gesperrt](./service-details.md#sperrung) ist; Admin-Routen bleiben verfügbar. Der Job `collect-stats` überspringt gesperrte Services
- Ohne aktiven Container im Abonnement antworten die Endpoints mit 404
- IDs werden vor jedem SSH-Aufruf geprüft: Container- und Netzwerk-IDs hexadezimal, Image-IDs `sha256:<hex>` oder hexadezimal, Volume-Namen `[a-zA-Z0-9][a-zA-Z0-9_.-]*`; Listenbefehle übergeben nur IDs, die Docker selbst ausgegeben hat
- SSH-Ziele müssen literale IPv4/IPv6 aus dem Server-Info-Snapshot sein; private Schlüssel bleiben auf dem Server

## Benachrichtigungen

| Ereignis                  | Kanal                              | Wann                                                                                                                                                                                                                                                           |
| ------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `addon.collection_failed` | Webhook (keine E-Mail)             | Die SSH-/Docker-Erfassung einer Position ist fehlgeschlagen                                                                                                                                                                                                    |
| `addon.action_performed`  | Webhook (keine E-Mail)             | Ein Container wurde gestartet, gestoppt oder neu gestartet, eine Ressource entfernt, Limits geändert oder ein Swarm, seine Server, Stacks oder Dienste geändert                                                                                                |
| `addon.notice`            | Benachrichtigungszentrale, Webhook | Ein Swarm ist gestartet, hat ein Problem mit einem Server oder Stack, ist nicht erreichbar, wurde wiederhergestellt oder verliert bald seine Mehrheit, ein Dienst wartet auf seinen Server oder seine Daten fehlen oder sind veraltet, und wenn das vorbei ist |

`addon.action_performed` enthält `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` und `resourceId`. Siehe [Webhooks](./webhooks.md).

## Weiterführende Themen

- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Interconnect](./interconnect.md)
- [Serverbereitstellung](./server-provisioning.md)
