<!-- nav: OpenTelemetry -->

# OpenTelemetry

Optionale Prometheus-Metriken und OTLP-Export für den Decabill Billing Manager. Standardmäßig deaktiviert; aktivieren Sie die Funktion ausdrücklich, wenn ein Scraper oder Collector bereitsteht.

## Anwendung

| App                     | Standard-Port | Fallback für den Service-Namen |
| ----------------------- | ------------- | ------------------------------ |
| Backend Billing Manager | `3200`        | `decabill-billing-manager`     |

Die Variablen finden Sie unter [Umgebungskonfiguration](../deployment/environment-configuration.md#opentelemetry).

## Not-Aus

OpenTelemetry ist **deaktiviert**, sofern nicht alle folgenden Bedingungen erfüllt sind:

1. `OTEL_ENABLED` ist genau `true` (jeder andere Wert deaktiviert das Modul).
2. `OTEL_USERNAME` und `OTEL_PASSWORD` sind nach dem Trimmen beide nicht leer.

Ist die Funktion deaktiviert, wird keine Metrik-Route registriert, das SDK startet nicht, und die Startprotokolle erklären den Grund.

## Metrik-Endpunkt

Ist die Funktion aktiviert, wird das Prometheus-Exposition-Format unter **`OTEL_METRICS_PATH`** (Standard **`/otel/metrics`**) im HTTP-Root ausgeliefert, also **außerhalb** des globalen Präfixes `/api`.

- **Authentifizierung:** HTTP Basic mit `OTEL_USERNAME` / `OTEL_PASSWORD`.
- **Content-Type:** `text/plain` (Prometheus-Exposition-Format).
- **Nicht authentifizierte Requests:** `401 Unauthorized`.

### Schnelltests

```bash
curl -u user:pass http://localhost:3200/otel/metrics
curl -i http://localhost:3200/otel/metrics   # expect 401
```

Ersetzen Sie `user:pass` durch Ihre konfigurierten Zugangsdaten. Wenn Sie `OTEL_METRICS_PATH` überschreiben, passen Sie die URL entsprechend an.

## Startprotokolle

Bei der Modulinitialisierung protokolliert der Prozess eine Zeile:

- **Deaktiviert:** `OpenTelemetry disabled: <reason>`
- **Aktiviert:** `OpenTelemetry enabled: metricsPath=/otel/metrics, serviceName=<name>, otlp=enabled|disabled`

## Metriken im Überblick

### Gemeinsam

| Bereich                   | Beschreibung                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host-Metriken**         | Node- und Prozessmetriken über `nestjs-otel`                                                                                                                      |
| **Runtime-Gauge**         | `otel_enabled` (1, wenn das SDK gestartet ist)                                                                                                                    |
| **Auto-Instrumentierung** | HTTP-Instrumentierung; genau `/health`, `/api/health` und der Metrikpfad sind ausgenommen; Werte von URL-Query-Parametern werden in exportierten Spans geschwärzt |

### Abrechnungsspezifisch

Der Billing Manager registriert die zentrale BullMQ-Abrechnungs-Queue und stellt Gauges für die Job-Anzahl (`bullmq_queue_jobs_*`) pro Queue-Status bereit, die alle 15 Sekunden abgefragt werden.

Fachliche Gauges (Meter `forepath.decabill`, alle 60 Sekunden abgefragt, wenn OTEL aktiviert ist und der Prozess die HTTP-API bedient, `QUEUE_ROLE` `api` oder `all`). Jede Mandanten-Gauge trägt `tenant_id` (ein Satz von Zeitreihen pro konfiguriertem Mandanten). Betrags-Gauges lauten auf die funktionale Währung des Mandanten zum heutigen Kurs (Label `currency`; Beträge ohne Kurs werden ausgelassen); ändert sich die funktionale Währung, entfällt die Zeitreihe der alten Währung. Status-Gauges haben eine Zeitreihe pro bekanntem Status (mit Nullen aufgefüllt); unbekannte Werte werden unter `other` summiert.

| Gauge                                            | Labels     | Beschreibung                                                                                                  |
| ------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------- |
| `decabill.invoices.open`                         | `status`   | Anzahl offener/überfälliger Rechnungen nach Status                                                            |
| `decabill.invoices.overdue`                      | -          | Anzahl überfälliger Rechnungen                                                                                |
| `decabill.invoices.open_total`                   | `currency` | Summe von `balance_due` über offene/überfällige Rechnungen                                                    |
| `decabill.open_positions.unbilled_total`         | `currency` | Nicht abgerechneter Betrag aller Kunden (wie in der Admin-Übersicht); höchstens alle 15 Minuten neu berechnet |
| `decabill.open_positions.unbilled_users`         | -          | Benutzer mit nicht abgerechneten offenen Posten                                                               |
| `decabill.subscriptions`                         | `status`   | Abonnements nach Status                                                                                       |
| `decabill.subscriptions.active`                  | -          | Anzahl aktiver Abonnements                                                                                    |
| `decabill.customers`                             | -          | Kundenprofile                                                                                                 |
| `decabill.suppliers`                             | -          | Lieferantenprofile                                                                                            |
| `decabill.promotions.active`                     | -          | Aktionen, die aktiviert sind und sich in ihrem Einlösezeitraum befinden                                       |
| `decabill.projects`                              | `status`   | Abrechnungsprojekte nach Status (`active` / `archived`)                                                       |
| `decabill.project_tickets`                       | `status`   | Projekt-Tickets (Aufgaben) nach Status                                                                        |
| `decabill.project_time.unbilled_minutes`         | -          | Nicht abgerechnete Projektzeit über alle Projekte                                                             |
| `decabill.project_time.billed_minutes`           | -          | Abgerechnete Projektzeit über alle Projekte                                                                   |
| `decabill.offers`                                | `status`   | Angebote nach Status                                                                                          |
| `decabill.offers.pending_total`                  | `currency` | Brutto der gesendeten (archivierten) Angebote, die auf eine Antwort warten                                    |
| `decabill.payables.open`                         | -          | Offene Lieferantenrechnungen (ausgestellt, teilweise bezahlt, überfällig)                                     |
| `decabill.payables.open_total`                   | `currency` | Offener Saldo der Lieferantenrechnungen                                                                       |
| `decabill.payables.draft`                        | -          | Entwürfe von Lieferantenrechnungen                                                                            |
| `decabill.dunning.cases`                         | `status`   | Mahnfälle nach Status                                                                                         |
| `decabill.dunning.cases_due`                     | -          | Aktive Mahnfälle, deren nächste Aktion fällig ist                                                             |
| `decabill.collection.cases`                      | `status`   | Inkassofälle nach Status                                                                                      |
| `decabill.spooler.jobs`                          | `status`   | Spooler-Jobs nach Status                                                                                      |
| `decabill.postal.letters`                        | `status`   | Briefe nach Status                                                                                            |
| `decabill.inventory.articles`                    | -          | Lagerartikel                                                                                                  |
| `decabill.inventory.low_stock`                   | -          | Aktive Artikel unter ihrem Mindestbestand                                                                     |
| `decabill.inventory.withdrawal_requests_pending` | -          | Offene Entnahmeanforderungen                                                                                  |
| `decabill.inventory.lendings_open`               | -          | Offene Ausleihen                                                                                              |
| `decabill.inventory.lendings_overdue`            | -          | Überfällige Ausleihen                                                                                         |
| `decabill.inventory.warehouses`                  | -          | Lager                                                                                                         |
| `decabill.vehicles`                              | `status`   | Fahrzeuge nach Status                                                                                         |
| `decabill.vehicles.maintenance_due`              | -          | Bald fällige Wartungen (nach Datum oder Kilometerstand-Vorlauf)                                               |
| `decabill.vehicles.maintenance_overdue`          | -          | Überfällige Wartungen                                                                                         |
| `decabill.vehicles.accidents_open`               | -          | Nicht abgeschlossene Unfälle                                                                                  |
| `decabill.vehicles.trips_incomplete`             | -          | Unvollständige Fahrten im Fahrtenbuch                                                                         |
| `decabill.vehicles.travel_unbilled`              | -          | Abrechenbare, noch nicht abgerechnete Dienstreisen                                                            |
| `decabill.cost_centers`                          | `state`    | Kostenstellen nach Zustand (`active`, `scheduled`, `expired`, `inactive`)                                     |

Instanzweite Gauge (ohne `tenant_id`):

| Gauge                                    | Labels | Beschreibung                                                                                         |
| ---------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------- |
| `decabill.stored_files.pending_backfill` | -      | Zeilen im Register gespeicherter Dateien, die noch auf das Nachtragen von Digest und Signatur warten |

Ereigniszähler (Meter `forepath.decabill`, Label `tenant_id` an jedem Zähler). Sie werden von dem Prozess erfasst, der das Ereignis verarbeitet, oft von einem Worker: Sammeln Sie die Zähler der Worker per OTLP-Push (siehe unten) und aggregieren Sie mit `sum by`. Labels sind ausschließlich Enums, nie Kundendaten, Belegnummern oder Aktionscodes.

| Zähler                              | Labels                         | Beschreibung                                                                                                                 |
| ----------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `decabill.invoices.issued`          | `document_type`                | Ausgestellte Dokumente: `invoice`, `void_document` (Storno), `credit_document` (Teilgutschrift)                              |
| `decabill.invoices.paid`            | `payment_source`               | Durch eine Zahlung beglichene Rechnungen (`auto` / `checkout`)                                                               |
| `decabill.invoices.overdue_marked`  | -                              | Als überfällig markierte Rechnungen                                                                                          |
| `decabill.payments`                 | `outcome`, `processor`, `mode` | Zahlungsereignisse (`initiated`, `succeeded`, `failed`, `canceled`) pro Zahlungsanbieter-Typ und Modus (`auto` / `checkout`) |
| `decabill.offers.transitions`       | `to_status`                    | Statusänderungen von Angeboten (`archived` = gesendet, `accepted`, `declined`, `revoked`, `expired`)                         |
| `decabill.dunning.notices_issued`   | `level`                        | Ausgestellte Mahnungen pro Mahnstufe                                                                                         |
| `decabill.collection.handovers`     | -                              | An ein Inkassounternehmen übergebene Fälle                                                                                   |
| `decabill.services.suspended`       | `source`                       | Gesperrte Dienste (z. B. nach einer Mahnung)                                                                                 |
| `decabill.spooler.jobs_finished`    | `outcome`                      | Spooler-Jobs, die einen Endstatus erreicht haben (`completed`, `failed`, `cancelled`)                                        |
| `decabill.postal.letters_submitted` | `provider_type`                | An einen Postdienstleister übergebene Briefe                                                                                 |
| `decabill.promotions.redeemed`      | -                              | Einlösungen von Aktionen                                                                                                     |
| `decabill.datev_exports`            | `outcome`, `scope`             | DATEV-Exporte (`completed` / `failed`, Bereich `tenant` / `unified`)                                                         |

Gauges für Umsätze oder Ausgaben eines Zeitraums gibt es nicht: Nutzen Sie dafür die Statistikseiten oder die Buchhaltungsexporte.

### Anwendungsupdates

Registriert die Abrechnung das `UpdatesModule`, stellen gemeinsame Update-Gauges (Meter `forepath.updates`, alle 60 Sekunden abgefragt, wenn OTEL aktiviert ist) den Aktualitätsstand von Releases und Instanzen bereit. Die Labels enthalten immer `application_id` und `service_name`.

| Gauge                                  | Labels (zusätzlich)                                                            | Beschreibung                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `updates.info`                         | `installed_version`, `latest_version`, `update_state`, `last_check_status`     | Info-Gauge (`1`) für den prüfenden Prozess                            |
| `updates.update_available`             | -                                                                              | `1`, wenn dieser Prozess hinter der neuesten Version liegt, sonst `0` |
| `updates.instance_count`               | -                                                                              | Instanzen mit Heartbeat in Valkey                                     |
| `updates.outdated_instance_count`      | -                                                                              | Instanzen mit `update_state=update_available`                         |
| `updates.last_check_timestamp_seconds` | -                                                                              | Unix-Zeit des Abschlusses der letzten Prüfung (oder `0`, falls nie)   |
| `updates.instance_outdated`            | `instance_id`, `role`, `instance_service`, `installed_version`, `update_state` | `1`, wenn diese Instanz veraltet ist, sonst `0`                       |

Siehe **[Anwendungsupdates](./application-updates.md)**.

### Gemeinsame Zähler

Gemeinsame Bibliotheken erfassen Zähler und Histogramme mit geringer Kardinalität im Meter `forepath.shared` (keine personenbezogenen Daten in Labels). Sie erscheinen in jeder App, die die Bibliothek nutzt, sobald OTEL aktiviert ist.

| Metrik                                       | Typ       | Labels                                                  | Beschreibung                                                                                                                 |
| -------------------------------------------- | --------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `notifications.events.emitted_total`         | Counter   | `app`, `event_type`, `tenant_id` (nur Mandantenbereich) | Jedes veröffentlichte Geschäftsereignis, gezählt vor dem Abgleich mit Webhook-Endpunkten                                     |
| `notifications.events.published_total`       | Counter   | `channel`, `event_type`, `app`                          | Zustellungen, die pro passendem Endpunkt (`webhook`) oder pro E-Mail-Benachrichtigung (`email`) in die Queue gestellt wurden |
| `notifications.delivery.attempts_total`      | Counter   | `channel`, `outcome`, `http_status_class`               | Zustellversuche für Webhooks / E-Mails                                                                                       |
| `notifications.delivery.duration_ms`         | Histogram | `channel`, `outcome`, `http_status_class`               | Dauer eines Zustellversuchs                                                                                                  |
| `notifications.delivery.auto_disabled_total` | Counter   | `channel`                                               | Nach wiederholten Fehlern deaktivierte Webhook-Endpunkte                                                                     |
| `email.smtp.send_total`                      | Counter   | `outcome`                                               | SMTP-Versendungen (`success`, `failed`, `disabled`)                                                                          |
| `email.smtp.send_duration_ms`                | Histogram | `outcome`                                               | Dauer eines SMTP-Versands                                                                                                    |
| `redis_cache.operations_total`               | Counter   | `operation`, `outcome`                                  | Cache-`get` / -`set` nach `hit`, `miss`, `error`, `disabled`                                                                 |
| `redis_cache.operation_duration_ms`          | Histogram | `operation`, `outcome`                                  | Dauer einer Cache-Operation                                                                                                  |
| `typeorm.query.slow_total`                   | Counter   | -                                                       | Abfragen über dem Schwellenwert für langsame Abfragen                                                                        |
| `typeorm.query.slow_duration_ms`             | Histogram | -                                                       | Dauer langsamer Abfragen                                                                                                     |
| `auth.requests.total`                        | Counter   | `outcome`                                               | Abgelehnte (`unauthorized`) authentifizierte Requests                                                                        |
| `origin_allowlist.rejected_total`            | Counter   | -                                                       | Von der Origin-Erlaubnisliste abgelehnte Requests                                                                            |
| `rate_limit.rejected_total`                  | Counter   | -                                                       | Vom Rate Limiter abgelehnte Requests (`429`)                                                                                 |
| `ssrf.guard.blocked_total`                   | Counter   | `guard`, `reason`                                       | Vom SSRF-Schutz blockierte ausgehende Ziele                                                                                  |
| `dynamic_provider.load_total`                | Counter   | `outcome`                                               | Ladevorgänge dynamischer Provider-Plugins                                                                                    |
| `provisioning_geography.catalog_fetch_total` | Counter   | `provider`, `outcome`                                   | Abrufe des Standortkatalogs von Providern                                                                                    |

Bei mehreren Replikaten (oder API- und Worker-Prozessen) exportiert jeder Prozess seine eigenen Zähler: Aggregieren Sie mit `sum by`.

### Gauges der Aufgabenzentrale

Der Billing Manager fragt den Snapshot seiner Aufgabenzentrale pro konfiguriertem Mandanten alle `OTEL_ACTION_CENTER_INTERVAL_SECONDS` Sekunden ab (Standard `300`) und exportiert die Summen offener Aufgaben pro Gruppe (Meter `forepath.decabill`). Exportiert werden nur Gruppensummen, nie Einträge oder deren Parameter; Gruppen, die wegfallen, werden auf `0` zurückgesetzt.

| Gauge                          | Labels                                              | Beschreibung                                    |
| ------------------------------ | --------------------------------------------------- | ----------------------------------------------- |
| `decabill.action_center.items` | `type`, `category`, `severity`, `kind`, `tenant_id` | Offene Einträge der Aufgabenzentrale pro Gruppe |

Nur erfasst, wenn OTEL aktiviert ist und der Prozess die HTTP-API bedient (`QUEUE_ROLE` `api` oder `all`). Jedes API-Replikat exportiert dieselben Werte: Fragen Sie mit `max by (...)` ab, nicht mit `sum`.

## Metriken der Frontend-Server

Die Express-Server der Frontends (Consoles, Landingpages, Dokumentation) bieten denselben Not-Aus, dieselbe Basic-Authentifizierung und `OTEL_METRICS_PATH`. Jede `docker-compose.yaml` enthält die `OTEL_*`-Variablen, standardmäßig deaktiviert.

| Server          | Standard-Port | Fallback für den Service-Namen |
| --------------- | ------------- | ------------------------------ |
| Billing Console | `4202`        | `decabill-billing-console`     |
| Landingpage     | `4200`        | `decabill-landingpage`         |
| Dokumentation   | `4201`        | `decabill-docs`                |

- Die Scrape-Route wird vor Security-Headern, statischen Dateien, SSR und Sprachbehandlung beantwortet; sie wird daher nie gecacht oder gerendert, und die SSR-Prüfung der erlaubten Hosts greift nicht. Ist OTEL deaktiviert, fällt der Pfad an die normale App durch (SSR- bzw. SPA-Fallback).
- Host- und Prozessmetriken sowie `otel_enabled` wie bei den Backends (keine Auto-Instrumentierung).

| Metrik                              | Typ       | Labels                                  | Beschreibung                                      |
| ----------------------------------- | --------- | --------------------------------------- | ------------------------------------------------- |
| `frontend.http.requests`            | Counter   | `route_group`, `status_class`, `method` | Beantwortete Requests (Meter `forepath.frontend`) |
| `frontend.http.request.duration_ms` | Histogram | `route_group`, `status_class`, `method` | Dauer eines Requests                              |

`route_group` ist eines von `static`, `runtime_config` (`GET /config`), `ssr`, `index` (SPA-`index.html`) oder `other`; rohe Pfade werden nie zu Labels. Scrapes des Metrikpfads werden nicht gezählt.

```bash
curl -u user:pass http://localhost:4200/otel/metrics
```

## Optionaler OTLP-Export

Setzen Sie `OTEL_EXPORTER_OTLP_ENDPOINT`, um Traces und Logs an einen OTLP-HTTP-Empfänger zu senden. Dieselben Zugangsdaten werden als Basic-Authentifizierung bei OTLP-Requests mitgesendet. Werte von Query-Parametern in den URL-Attributen exportierter Spans (`url.full`, `http.url`, `http.target`, `url.query`) werden durch `REDACTED` ersetzt (die Namen bleiben erhalten), sodass Token, signierte Links und OAuth-Codes nie das Trace-Backend erreichen.

### OTLP-Push von Metriken

Ist `OTEL_EXPORTER_OTLP_ENDPOINT` gesetzt, werden Metriken zusätzlich zum Prometheus-Endpunkt alle `OTEL_METRIC_EXPORT_INTERVAL` Millisekunden (Standard `60000`) an `<endpoint>/v1/metrics` gepusht (der Pfad wird angehängt, sofern er nicht bereits vorhanden ist). Worker- und Scheduler-Prozesse (`QUEUE_ROLE=worker|scheduler`) haben keine HTTP-Route; ihre Zähler (z. B. Zustellversuche) sammeln Sie daher über den Push. Frontend-Server pushen auf dieselbe Weise.

## Weiterführende Dokumentation

- **[Umgebungskonfiguration](../deployment/environment-configuration.md#opentelemetry)** Variablenreferenz
- **[Hintergrund-Jobs](../deployment/background-jobs.md)** BullMQ-Rollen und -Queues

## API-Referenz

- [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml) `GET /otel/metrics` (Root-Server)
