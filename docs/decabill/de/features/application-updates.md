<!-- nav: Anwendungsupdates -->

# Anwendungsupdates (Decabill)

Eigenständige Funktion zum **Prüfen und Melden** neuerer Releases aus dem
GitHub-Repository [`forepath/one`](https://github.com/forepath/one/releases).
Sie installiert Updates **nicht** automatisch, da sich die Bereitstellungsvarianten unterscheiden.

Die Funktion ist unabhängig von den Payloads der Identity-Anmeldung und von Kundenprofilen.

## Zugriff (nur für Admins)

| Oberfläche   | Pfad / Regel                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Admin-UI     | `/updates` (Admin Guard)                                                                                                  |
| REST         | `GET/POST /admin/billing/updates*`                                                                                        |
| PAT          | Admin-Rolle + Scope `updates:admin`                                                                                       |
| Seitenleiste | Eintrag im Admin-Modus (Bereich System) + Badge, wenn ein Update verfügbar ist (im Benutzermodus auch am Eintrag „Modus“) |

Benutzer ohne Admin-Rechte erhalten von der API `401`/`403` und sehen weder den Navigationseintrag noch das Badge.

## Architektur

Das gemeinsame Nest-Modul `@forepath/shared/backend/feature-updates` (`UpdatesModule.register`)
folgt dem Erweiterungsmuster von Benachrichtigungen und Webhooks. Decabill registriert es in
`BillingUpdatesModule` mit:

- `applicationId` / `productScope`: `decabill`
- `serviceName`: `billing-manager`
- `controllerPath`: `admin/billing/updates`
- Queue: `billing`

Der Zustand liegt in **Valkey** (derselben Valkey-Instanz wie BullMQ, mit Schlüsseln unter `VALKEY_KEY_PREFIX`).
Für den Update-Zustand gibt es keine TypeORM-Tabellen.

```mermaid
flowchart TD
  Scheduler[Scheduler]
  GitHub[GitHub Releases API]
  Valkey[("Valkey<br/>Release-Snapshot + Instanzeinträge")]
  Heartbeats["Heartbeats von api / worker / scheduler"]

  Scheduler -->|"tägliche Prüfung (update-check)"| GitHub
  Scheduler --> Valkey
  GitHub --> Valkey
  Heartbeats --> Valkey
```

## Instanzidentität

Jeder billing-manager-Prozess meldet etwa alle 60 s einen Heartbeat mit:

- Stabiler `instanceId`: Umgebungsvariable `INSTANCE_ID`, sonst `{serviceName}:{role}:{hostname}`
- Rolle: `QUEUE_ROLE` (`api` / `worker` / `scheduler` / `all`)
- Installierte Version: `VERSION` oder `APP_VERSION` (fest in Release-Images eingebaut; zur Laufzeit
  optional überschreibbar)
- Zustand der Abhängigkeiten: Valkey, BullMQ-Queue, Datenbank
- Hostname, Laufzeit seit Start, Umgebung

## Job für die Update-Prüfung

| Eintrag            | Wert                                               |
| ------------------ | -------------------------------------------------- |
| Job-Name           | `update-check`                                     |
| Zeitplan           | Cron `UPDATE_CHECK_CRON` (Standard `0 0 * * *`)    |
| Zeitzone           | `UPDATE_CHECK_TIMEZONE` (Standard `Europe/Berlin`) |
| Manueller Auslöser | `POST /admin/billing/updates/check` (Admin)        |

Ablauf: neuestes GitHub-Release abrufen → Releases auflisten, die neuer als die installierte
Version sind → Changelogs parsen und zusammenführen → Snapshot speichern → `updateState` je Instanz
neu berechnen → bei Zustandswechseln Webhook-Ereignisse senden.

## Eingrenzung des Changelogs

Die Release Notes folgen dem Conventional-Changelog-Format aus `CHANGELOG.md`.
Die Prüfung sammelt die Stichpunkte **aller veröffentlichten Releases ohne Vorabversion, die neuer
als die installierte Version sind**, bis einschließlich des neuesten (nicht nur den Text des neuesten
Releases). Jeder Stichpunkt wird so eingeordnet:

1. Conventional-`(scope)`, sofern vorhanden
2. Sonst das führende Produkt-Token `agenstra` / `decabill`
3. Sonst `shared`

Die Decabill-Oberfläche zeigt nur Einträge für **decabill + shared**.

## Admin-API

| Methode | Pfad                            | Zweck                                                 |
| ------- | ------------------------------- | ----------------------------------------------------- |
| `GET`   | `/admin/billing/updates`        | Vollständiger Zustand (Instanzen, Changelog, Release) |
| `GET`   | `/admin/billing/updates/status` | Kompakte Zusammenfassung (Admin-Badge)                |
| `POST`  | `/admin/billing/updates/check`  | Sofortige Prüfung in die Queue stellen                |

## Leeren von Valkey

- Instanzeinträge erscheinen wieder, sobald die Heartbeats weiterlaufen (deterministische IDs bleiben stabil).
- Der Release- bzw. Prüf-Snapshot ist nach der nächsten erfolgreichen Prüfung wieder vorhanden.
- Die nächste Prüfung kann Webhook-Ereignisse für Zustandswechsel erneut senden (nach dem Leeren erwartet).

## Konfiguration

| Variable                    | Zweck                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VERSION` / `APP_VERSION`   | Vom Prozess gemeldete installierte Version. Release-Builds bauen `VERSION` über Docker-`ARG`/`ENV` in jedes Container-Image ein (`release.yml` setzt `VERSION` aus `needs.publish.outputs.new_release_version`; Image-Targets übergeben `--build-arg VERSION` aus der Umgebung des Hosts bzw. der CI, sonst gilt der Dockerfile-Standardwert `0.0.0`). Eine gesetzte Umgebungsvariable zur Laufzeit überschreibt den eingebauten Wert. Nicht aufgelöste Platzhalter wie `$VERSION` werden ignoriert. |
| `INSTANCE_ID`               | Optionale Überschreibung für eine stabile Instanz-ID                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `UPDATE_CHECK_GITHUB_TOKEN` | Optionaler GitHub-Token für die Releases API                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `UPDATE_CHECK_CRON`         | Cron für die tägliche Prüfung (Standard `0 0 * * *`)                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `UPDATE_CHECK_TIMEZONE`     | Zeitzone für den Cron (Standard `Europe/Berlin`)                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

## OpenTelemetry

Ist OpenTelemetry für die billing-manager-API tatsächlich aktiv, veröffentlicht der gemeinsame
`UpdatesMetricsCollector` Gauges zu Updates (Meter `forepath.updates`, alle 60 Sekunden
abgefragt). Siehe **[OpenTelemetry](./opentelemetry.md#anwendungsupdates)**.

## Benachrichtigungsereignisse (nur Webhook)

Siehe [Webhooks](./webhooks.md#anwendungsupdates). Es gibt keinen E-Mail-Kanal.

## Frontend

Gemeinsame Bibliotheken:

- `@forepath/shared/frontend/data-access-updates`
- `@forepath/shared/frontend/feature-updates`

In die Billing Console mit `adminGuard` eingebunden. Über das optionale `Environment.appVersion`
lässt sich die Build-Version der Konsole auf der Seite „Updates“ anzeigen.

## Nicht im Umfang

- Installation von Updates auf laufenden Instanzen per Klick oder automatisch
- Kopplung an Anmelde- oder Kundenprofil-DTOs
