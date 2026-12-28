<!-- nav: Container -->

# Container

Eigenes Decabill-Add-on-Modul, das auf der Seite [Servicedetails](./service-details.md) alle Docker-Ressourcen des Hosts eines Service zeigt (Compose-Projekte, Container, Images, Volumes, Netzwerke), mit Nutzungsverlauf, Logs und grundlegenden Aktionen.

Das Add-on Container ist ein **in sich geschlossener eigener Contributor**:

- **Backend** (`contributors/container-manager`): Nest-Modul mit Controllern, Services, Entities, Repositories, Einstellungen und der Definition des Add-on-Moduls. Der Rest von Decabill kennt nur die allgemeinen Hooks der Add-on-Module (Service-Tabs, Jobs, Metriken, Einstellungen, `getServiceSummary`).
- **Konsole** (`contributors/container-manager`): das Modul `containerManagerContributorUi` mit Service-Tab, NgRx-Store, HTTP-Service, Typen und den Bezeichnungen seiner Einstellungen.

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

| Aktion            | Ablauf                                                                                                                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anlegen           | **+** in der Ressourcenliste: Projektname, Compose-Datei und optional `.env`. Die Dateien landen in `/opt/compose/<Name>`; Decabill prüft sie (`docker compose config`), lädt auf Wunsch neue Images und startet mit `up -d` |
| Bearbeiten        | Stift am Projekt: die Dateien, wie sie auf dem Host liegen. Beim Speichern wird zuerst geprüft (bei Fehlern ändert sich nichts), dann installiert und `up -d --remove-orphans` ausgeführt                                    |
| Neu bereitstellen | Wendet die aktuellen Dateien ohne Änderungen erneut an (`up -d --force-recreate`)                                                                                                                                            |
| Entfernen         | `docker compose down --remove-orphans`; optional auch die Volumes des Projekts. Hier angelegte Projekte verlieren zusätzlich ihr Verzeichnis                                                                                 |

Anlegen, Bearbeiten und Neu bereitstellen können zuerst neue Images laden und anonyme Volumes neu erstellen (`--renew-anon-volumes`, deren Daten gehen verloren). Aus mehreren Compose-Dateien gestartete Projekte lassen sich neu bereitstellen und entfernen, aber nicht bearbeiten. Die zuletzt gespeicherte Compose-Datei und `.env` liegen zusätzlich verschlüsselt (AES-256-GCM) in Decabill; sie erscheinen nie in Webhooks oder Audit-Einträgen.

### Verwaltete Projekte

Projekte, die ein anderes Add-on über die interne Modul-API des Add-ons Container bereitstellt (`ContainerManagerModuleApi`: `deployOwned`, `redeployOwned`, `removeOwned`, `listOwned`; `listNetworks` listet die Docker-Netzwerke des Hosts mit ihren Eigentümern), gehören diesem Add-on, z. B. die Installationen des [Application Stores](./application-store.md). Die Projektzeile speichert `owner_module` / `owner_ref`, und der Eigentümer setzt die Labels `io.decabill.owner` / `io.decabill.owner-ref` auf die Services, Volumes und Netzwerke des Projekts.

- Der Tab listet verwaltete Projekte, Container, Volumes und Netzwerke mit Schloss und "Verwaltet von …"; Bearbeiten, Neu bereitstellen und Entfernen des Projekts, Starten / Stoppen / Neustarten seiner Container und das Entfernen seiner Volumes oder Netzwerke sind deaktiviert. Logs, Auslastung und Details bleiben verfügbar.
- Die API lehnt solche Änderungen mit `409` und `code: CONTAINER_MANAGER_OWNED_BY_MODULE` ab (Eigentümer in `owner`). Die Prüfung läuft auch auf dem Host: Aktionen auf einem Container, Volume oder Netzwerk mit Eigentümer-Label werden abgelehnt, bevor Docker aufgerufen wird.
- Hier gespeicherte Compose-Dateien dürfen die Labels `io.decabill.owner` nicht setzen (`400`).
- Ein Projekt, das im erweiterten Modus des Stores aus einer Vorlage entsteht, ist ein normales Projekt; `origin` (`application-store:<app>@<version>`) hält nur zur Information fest, woher es stammt.
- Das Add-on [Backups](./backups.md) nutzt die Bestandsliste dieses Add-ons, um Compose-Projekte und Volumes in seinen Backup-Plänen anzubieten. Das Wiederherstellen eines Projekts ersetzt seinen Ordner und seine Volumes und startet es wieder; hier bleibt es ein normales Projekt.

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
| Admin      | gleich  | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/container-manager/…` | `subscriptions:admin` |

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

| Ereignis                  | Kanal                  | Wann                                                                                     |
| ------------------------- | ---------------------- | ---------------------------------------------------------------------------------------- |
| `addon.collection_failed` | Webhook (keine E-Mail) | Die SSH-/Docker-Erfassung einer Position ist fehlgeschlagen                              |
| `addon.action_performed`  | Webhook (keine E-Mail) | Ein Container wurde gestartet, gestoppt oder neu gestartet, oder eine Ressource entfernt |

`addon.action_performed` enthält `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` und `resourceId`. Siehe [Webhooks](./webhooks.md).

## Weiterführende Themen

- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Serverbereitstellung](./server-provisioning.md)
