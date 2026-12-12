<!-- nav: Container Manager -->

# Container Manager

Eigenes Decabill-Addon-Modul, das auf der Seite [Servicedetails](./service-details.md) für integrierte Stacks (Docker-Hosts) Einblicke in den Docker-Host bietet: Container, Ressourcenverbrauch und Overlay-Netzwerke.

Container Manager ist ein **eigenes Contributor-Modul**: Das Nest-HTTP liegt in `ContainerManagerContributorModule` (wird vor dem Listen importiert), Konsolen-Tab und NgRx liegen in `containerManagerContributorUi`. REST-Pfade, operationIds und Autorisierung bleiben unverändert. Plugin-HTTP anderer Contributors wird über Umgebungsvariablen geladen; diese Oberfläche ist dagegen zur Build-Zeit fest eingebaut.

## Übersicht

| Aspekt           | Details                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| Katalogschlüssel | `container-manager`                                                                          |
| Modulschlüssel   | `container-manager`                                                                          |
| Typ              | `module` (eigener Contributor; auch über `DYNAMIC_ADDON_MODULES` ladbar)                     |
| Service-Tab      | `id: container-manager`, Bezeichnung `Container Manager`, `order: 100`                       |
| Bereitstellung   | `provision` / `teardown` tun nichts (Docker ist auf dem integrierten Host bereits vorhanden) |
| Preise           | Der Katalog-Seed verwendet standardmäßig einen kostenlosen monatlichen Grundpreis (`0`)      |

Container Manager wird Tarifen **nicht** aufgezwungen. Tarife mit integrierter Bereitstellung stellen nur sicher, dass das Katalog-Add-on existiert; Admins bieten es wie jedes andere Add-on an, entweder in den Add-on-Listen des Tarifs (auf Wunsch verpflichtend) oder als Unter-Add-on des integrierten Stacks (siehe [Add-ons: Unter-Add-ons](./addons.md#unter-add-ons)). Tarife, denen es früher automatisch angehängt wurde, behalten ihre gespeicherten Listen. Siehe [Add-ons: Integrierte Stacks und Container Manager](./addons.md#integrierte-stacks-und-container-manager).

## REST-API

Voraussetzung ist ein **aktives** Abonnement-Addon mit `moduleKey: container-manager` sowie eine erreichbare öffentliche IP und der private SSH-Schlüssel der Position.

| Zielgruppe | Methode | Pfad                                                                                                      | Scope                 |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------- | --------------------- |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/container-manager/containers`                             | `subscriptions:read`  |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/container-manager/containers/{containerId}/stats-history` | `subscriptions:read`  |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/container-manager/containers/{containerId}/logs`          | `subscriptions:read`  |
| Kunde      | GET     | `/subscriptions/{subscriptionId}/items/{itemId}/container-manager/networks`                               | `subscriptions:read`  |
| Admin      | GET     | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/container-manager/...` (gleiche Suffixe)    | `subscriptions:admin` |

Die Antwortformate entsprechen den OpenAPI-Schemas `ContainerManagerContainersResponse`, `ContainerManagerStatsHistoryResponse`, `ContainerManagerLogsResponse` und `ContainerManagerNetworksResponse`.

Die Positionsdetails können eine kompakte `containerManager`-Zusammenfassung (`containerCount`, `healthyCount`, `lastCollectedAt`) aus der letzten erfolgreichen Erfassung durch den **Worker** enthalten (`billing_container_stats_summaries`). Bis zum ersten Lauf von collect-stats bleiben die Zähler bei `0`.

## Regelmäßige Erfassung

Messwerte für die Diagramme werden **nicht** beim Öffnen des Container-Manager-Tabs oder des stats-history-Endpoints erfasst. Stattdessen läuft der eingebaute Contributor-Job `collect-stats` des Addon-Moduls `container-manager` auf dem BullMQ-Worker von Billing:

| Baustein              | Details                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Dispatcher            | Der wiederkehrende `contributor-collect.coordinator` verteilt pro Mandant auf `contributor-collect.unit`         |
| Coordinator-Intervall | `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` (Standard `30000`)                                                        |
| Deaktivieren          | `BILLING_CONTRIBUTOR_COLLECT_ENABLED=false`                                                                      |
| Job-Intervall         | `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL` (Standard `60000`, begrenzt auf 15 s bis 24 h)                      |
| SSH-Parallelität      | `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY` (Standard `3`)                                                   |
| Persistenz            | `billing_container_stats_samples` (60 Punkte pro Position und Container) und `billing_container_stats_summaries` |

Voraussetzungen (im Zweifel abgelehnt): aktiver Abonnementstatus, `provisioningStatus === active`, Provider-Referenz, literale öffentliche IPv4/IPv6, SSH-Schlüssel und ein **aktives** Modul-Addon `container-manager`. Benutzerdefinierte CloudInit-Hosts werden nur einbezogen, wenn dieses Addon im Abonnement enthalten ist.

`GET .../stats-history` liest zwischengespeicherte Messwerte (nur Autorisierung und hexadezimale Container-ID). Ein leeres `points` ist vor dem ersten erfolgreichen Job gültig (auch im Zeitraum nach dem Anlegen, bevor der Host bereitgestellt ist). Tabelle, Topologie und Logs nutzen weiterhin SSH auf Abruf (`listContainers` / `listNetworks` / `getLogs`) und ergänzen den Diagrammverlauf **nicht**.

Der Container-Manager-Tab fragt stats-history bei geöffnetem Tab etwa alle 30 s ab (gleiches Abbruchmuster wie beim Log-Polling).

## Erfassung per SSH

Die REST-Erfassung auf Abruf (Container, Logs, Netzwerke) läuft als `root` auf Port 22 mit dem SSH-Schlüssel der Bereitstellung und der zwischengespeicherten öffentlichen IP der Position:

1. Warten, bis der Host erreichbar ist
2. Docker-CLI nur lesend ausführen (`docker ps`, `docker stats --no-stream`, `docker logs --timestamps --tail`, `docker network ls` / `inspect`)
3. Für die Netzwerkkarte zusätzlich, falls verfügbar, die Host-Netzwerkkonfiguration lesend abfragen (`ip -j addr`, `ip -j route`); Host-Schnittstellen, Standard-Gateway und einen `internet`-Ausgangsknoten in die Docker-Topologie einfügen (ohne `ip` weich auf reine Docker-Daten zurückfallen)
4. NDJSON, JSON und Logtext in DTOs umwandeln; Größe der Log-Payload für die Oberfläche begrenzen
5. Bei einem Fehler einen allgemeinen Client-Fehler zurückgeben und `addon.collection_failed` veröffentlichen

Der collect-stats-Pfad im Worker nutzt dieselbe Auswertung von `docker ps` und `stats --no-stream`, schreibt Messwerte und veröffentlicht bei SSH-Fehlern denselben Webhook (er wirft keine Fehler an HTTP-Clients).

Es werden keine verändernden Docker-Befehle ausgeführt. Skriptausgaben und private Schlüssel erscheinen nie in Webhook-Payloads, in `last_error` oder in Meldungen für Kunden.

Der Container-Manager-Tab lädt Logs, sobald ein Container ausgewählt ist, und aktualisiert sie in einem kurzen REST-Polling-Intervall (ähnlich einem Logstream, aber ohne eigenen WebSocket).

## Sicherheit

- Kundenrouten setzen voraus, dass das Abonnement dem Kunden gehört; andernfalls kommt 404 zurück (keine Preisgabe der Existenz)
- Der Zugriff erfordert dieselben aktiven Abonnementstatus wie die Servicedetails (`active`, `pending_cancel`, `pending_withdrawal`, `pending_instant_cancel`, `pending_config_change`, `pending_backorder`) und eine aktive, bereitgestellte Position
- Admin-Routen erfordern ADMIN und `subscriptions:admin`; die Eigentümerschaft ist dort nicht erforderlich
- Kundenrouten liefern 403, solange der Service [gesperrt](./service-details.md#sperrung) ist; Admin-Routen bleiben verfügbar. Der Job `collect-stats` überspringt gesperrte Services
- Die Endpoints liefern 404, wenn Container Manager im Abonnement nicht aktiv ist
- Bei Erfassungsfehlern erscheint eine allgemeine Meldung (`Unable to collect container information`); Details stehen nur in den Server-Logs
- Private SSH-Schlüssel bleiben auf dem Server; Antworten von Container Manager enthalten sie nie
- SSH-Ziele müssen literale IPv4-/IPv6-Adressen aus dem Server-Info-Snapshot sein; Docker-Netzwerknamen werden in einfachen Anführungszeichen escaped, Null- und Zeilenumbruch-Bytes werden abgelehnt; Container-IDs für stats-history müssen hexadezimale Docker-IDs sein

## Echtzeit

Die Daten werden in erster Linie per **REST-Polling** aus dem Container-Manager-Tab abgerufen. AsyncAPI dokumentiert ein optionales künftiges Push-Event `billing/containerManagerUpdate` für den Raum `subscription:{id}:container-manager`, abgestimmt auf die Container-Zusammenfassung. Solange das Gateway dieses Event nicht sendet, sollten Clients weiterhin per REST abfragen.

## Benachrichtigungen

| Event                     | Kanal                  | Wann                                                           |
| ------------------------- | ---------------------- | -------------------------------------------------------------- |
| `addon.collection_failed` | Webhook (keine E-Mail) | Die SSH-/Docker-Erfassung für eine Position ist fehlgeschlagen |

Die Payload enthält Kennungen von Abonnement, Tarif und Addon, `itemId` sowie eine allgemeine `errorMessage`. Konfigurations-Snapshots und Secrets sind nie enthalten. Siehe [Webhooks](./webhooks.md).

## Weiterführende Themen

- [Add-ons](./addons.md)
- [Servicedetails](./service-details.md)
- [Server-Bereitstellung](./server-provisioning.md)
