<!-- nav: Anwendungsupdates -->

# Anwendungsupdates (Agenstra)

Eigenständige Funktion zum **Prüfen und Melden** neuerer Releases aus dem
GitHub-Repository [`forepath/one`](https://github.com/forepath/one/releases).
Sie spielt Updates **nicht** automatisch ein, da sich die Bereitstellungsvarianten unterscheiden.

Die Funktion ist unabhängig von den Payloads der Identity-Anmeldung und von
Decabill-Kundenprofilen.

## Zugriff (nur Administratoren)

| Oberfläche   | Pfad / Regel                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Admin-UI     | `/updates` (Admin-Guard)                                                                                                |
| REST         | `GET/POST /admin/updates*`                                                                                              |
| PAT          | Admin-Rolle + Scope `updates:admin`                                                                                     |
| Seitenleiste | Eintrag im Admin-Modus (Bereich System) + Badge, wenn ein Update verfügbar ist (im Benutzermodus auch am Modus-Eintrag) |

Benutzer ohne Admin-Rolle erhalten von der API `401`/`403` und sehen weder den Navigationseintrag noch das Badge.

## Architektur

Das gemeinsame Nest-Modul `@forepath/shared/backend/feature-updates` (`UpdatesModule.register`)
folgt demselben Erweiterungsmuster wie Benachrichtigungen und Webhooks. Agenstra registriert es in
`AgenstraUpdatesModule` mit:

- `applicationId` / `productScope`: `agenstra`
- `serviceName`: `agent-controller`
- `controllerPath`: `admin/updates`
- Queue: `agent-controller`

Der Zustand liegt in **Valkey** (derselbe Valkey wie für BullMQ, Schlüssel unter `VALKEY_KEY_PREFIX`).
Für den Update-Zustand gibt es keine TypeORM-Tabellen.

```mermaid
flowchart TD
  Scheduler[Scheduler]
  GitHub[GitHub Releases API]
  Valkey[("Valkey<br/>Release-Snapshot + Instanzzeilen")]
  Heartbeats["Heartbeats von API / Worker / Scheduler"]
  Controller[agent-controller]
  Manager[agent-manager]

  Scheduler -->|tägliche update-check| GitHub
  Scheduler --> Valkey
  GitHub --> Valkey
  Heartbeats --> Valkey
  Controller -->|"abrufen GET /api/instance-status"| Manager
```

## Instanzidentität

Jeder Prozess meldet regelmäßig (ca. alle 60 s) einen Heartbeat mit:

- Stabiler `instanceId`: Umgebungsvariable `INSTANCE_ID`, sonst `{serviceName}:{role}:{hostname}`
- Rolle: `QUEUE_ROLE` (`api` / `worker` / `scheduler` / `all`) im Controller
- Installierter Version: `VERSION` oder `APP_VERSION` (in Release-Images eingebaut; zur Laufzeit optional
  überschreibbar)
- Zustand der Abhängigkeiten: Valkey, BullMQ-Queue, Datenbank
- Hostname, Laufzeit, Umgebung

Agent-Manager-Prozesse (ohne Valkey) stellen `GET /api/instance-status` bereit. Die
Controller-**API** (oder `QUEUE_ROLE=all`) ruft die Endpunkte der Workspaces mit API-Schlüssel etwa
alle 60 Sekunden und bei jedem `update-check` ab und schreibt die Zeilen per Upsert in den Valkey des Controllers
(24 Stunden aufbewahrt, wie Heartbeats). Auch Workspaces mit OIDC-Anmeldung werden abgefragt. Ein Manager,
der drei Prüfungen in Folge verpasst, gilt als nicht erreichbar, siehe [Warteschlangen](./queues.md).
Für Manager-Rollen gilt `AGENT_MANAGER_ROLE`, sofern gesetzt.

## Job für die Update-Prüfung

| Eintrag         | Wert                                               |
| --------------- | -------------------------------------------------- |
| Job-Name        | `update-check`                                     |
| Zeitplan        | Cron `UPDATE_CHECK_CRON` (Standard `0 0 * * *`)    |
| Zeitzone        | `UPDATE_CHECK_TIMEZONE` (Standard `Europe/Berlin`) |
| Manueller Start | `POST /admin/updates/check` (Admin)                |

Schritte: optionaler Abruf der Manager → neuestes GitHub-Release abrufen → Releases auflisten, die neuer als die
installierte Version sind → Changelogs parsen und zusammenführen → Snapshot speichern →
`updateState` pro Instanz neu berechnen → bei Zustandswechseln Webhook-Ereignisse auslösen.

## Zuordnung der Changelog-Einträge

Die Release Notes folgen dem Conventional-Changelog-Format aus `CHANGELOG.md`.
Die Prüfung sammelt die Einträge **aller veröffentlichten Releases (ohne Vorabversionen), die neuer als die installierte
Version sind**, bis einschließlich des neuesten (nicht nur den Text des neuesten Releases). Jeder Eintrag wird so
zugeordnet:

1. Conventional `(scope)`, falls vorhanden
2. Sonst führendes Produkt-Token `agenstra` / `decabill`
3. Sonst `shared`

Die Agenstra-Oberfläche zeigt nur Einträge für **agenstra + shared**.

## Admin-API

| Methode | Pfad                    | Zweck                                                 |
| ------- | ----------------------- | ----------------------------------------------------- |
| `GET`   | `/admin/updates`        | Vollständiger Zustand (Instanzen, Changelog, Release) |
| `GET`   | `/admin/updates/status` | Kompakte Zusammenfassung (Admin-Badge)                |
| `POST`  | `/admin/updates/check`  | Sofortige Prüfung einreihen                           |

## Valkey leeren

- Instanzzeilen erscheinen wieder, sobald Heartbeats eintreffen (deterministische IDs bleiben stabil).
- Der Release- und Prüf-Snapshot ist nach der nächsten erfolgreichen Prüfung wieder vorhanden.
- Die nächste Prüfung kann Webhook-Ereignisse für Zustandswechsel erneut auslösen (nach dem Leeren zu erwarten).

## Konfiguration

| Variable                    | Zweck                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VERSION` / `APP_VERSION`   | Vom Prozess gemeldete installierte Version. Release-Builds bauen `VERSION` über Docker `ARG`/`ENV` in jedes Container-Image ein (`release.yml` setzt `VERSION` aus `needs.publish.outputs.new_release_version`; Image-Targets übergeben `--build-arg VERSION` aus der Umgebung des Hosts bzw. der CI, sonst gilt der Dockerfile-Standard `0.0.0`). Ist die Umgebungsvariable zur Laufzeit gesetzt, überschreibt sie den eingebauten Wert. Nicht aufgelöste Platzhalter wie `$VERSION` werden ignoriert. |
| `INSTANCE_ID`               | Optionale Überschreibung für eine stabile Instanz-ID                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `UPDATE_CHECK_GITHUB_TOKEN` | Optionales GitHub-Token für die Releases API                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `UPDATE_CHECK_CRON`         | Cron für die tägliche Prüfung (Standard `0 0 * * *`)                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `UPDATE_CHECK_TIMEZONE`     | Zeitzone für Cron (Standard `Europe/Berlin`)                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `AGENT_MANAGER_ROLE`        | Rollenbezeichnung des Manager-Containers (`api`, `worker`, …)                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## OpenTelemetry

Ist OpenTelemetry in der API des Agent Controllers tatsächlich aktiviert, veröffentlicht der gemeinsame
`UpdatesMetricsCollector` Gauges zu Updates (Meter `forepath.updates`, Abfrage
alle 60 Sekunden). Siehe **[OpenTelemetry](./opentelemetry.md#anwendungsupdates)**.

## Benachrichtigungsereignisse (nur Webhook)

Siehe [Webhooks](./webhooks.md#anwendungsupdates). Kein E-Mail-Kanal.

## Frontend

Gemeinsame Bibliotheken:

- `@forepath/shared/frontend/data-access-updates`
- `@forepath/shared/frontend/feature-updates`

In die Agent Console mit `adminGuard` eingebunden. Optional kann `Environment.appVersion`
die Build-Version der Konsole auf der Seite „Updates“ anzeigen.

## Nicht im Umfang

- Updates per Klick oder automatisch auf laufende Instanzen anwenden
- Kopplung an DTOs für Anmeldung oder Kundenprofile
