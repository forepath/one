<!-- nav: OpenTelemetry -->

# OpenTelemetry

Optionale Prometheus-Metriken und OTLP-Export für die Agenstra-Backend-Anwendungen. Standardmäßig deaktiviert; aktivieren Sie die Funktion ausdrücklich, sobald ein Scraper oder Collector bereitsteht.

## Anwendungen

| Anwendung                | Standard-Port | Fallback für den Service-Namen |
| ------------------------ | ------------- | ------------------------------ |
| Backend Agent Controller | `3100`        | `agenstra-agent-controller`    |
| Backend Agent Manager    | `3000`        | `agenstra-agent-manager`       |

Beide Anwendungen verwenden das gemeinsame OpenTelemetry-Modul aus `@forepath/shared/backend`. Die Variablen finden Sie unter [Umgebungskonfiguration](../deployment/environment-configuration.md#opentelemetry).

## Hauptschalter

OpenTelemetry ist **deaktiviert**, sofern nicht alle folgenden Bedingungen erfüllt sind:

1. `OTEL_ENABLED` ist exakt `true` (jeder andere Wert deaktiviert das Modul).
2. `OTEL_USERNAME` und `OTEL_PASSWORD` sind nach dem Trimmen beide nicht leer.

Im deaktivierten Zustand wird keine Metrik-Route registriert, das SDK startet nicht, und die Startprotokolle nennen den Grund (z. B. `OTEL_ENABLED is not exactly "true"` oder fehlende Zugangsdaten).

## Metrik-Endpoint

Im aktivierten Zustand wird das Prometheus-Exposition-Format unter **`OTEL_METRICS_PATH`** (Standard: **`/otel/metrics`**) an der HTTP-Wurzel bereitgestellt, also **außerhalb** des globalen Präfixes `/api`.

- **Authentifizierung:** HTTP Basic mit `OTEL_USERNAME` / `OTEL_PASSWORD`.
- **Content-Type:** `text/plain` (Prometheus-Exposition-Format).
- **Nicht authentifizierte Requests:** `401 Unauthorized`.

### Schnelltests

**Agent Controller (Port 3100):**

```bash
curl -u user:pass http://localhost:3100/otel/metrics
curl -i http://localhost:3100/otel/metrics   # expect 401
```

**Agent Manager (Port 3000):**

```bash
curl -u user:pass http://localhost:3000/otel/metrics
curl -i http://localhost:3000/otel/metrics   # expect 401
```

Ersetzen Sie `user:pass` durch Ihre konfigurierten Zugangsdaten. Wenn Sie `OTEL_METRICS_PATH` überschreiben, passen Sie die URL entsprechend an.

## Startprotokolle

Bei der Initialisierung des Moduls protokolliert der Prozess eine Zeile:

- **Deaktiviert:** `OpenTelemetry disabled: <reason>`
- **Aktiviert:** `OpenTelemetry enabled: metricsPath=/otel/metrics, serviceName=<name>, otlp=enabled|disabled`

`otlp=enabled` erscheint, wenn `OTEL_EXPORTER_OTLP_ENDPOINT` gesetzt ist (Traces und Logs werden mit derselben Basic-Authentifizierung wie die Metriken exportiert).

## Metriken im Überblick

### Gemeinsam (alle aktivierten Anwendungen)

| Bereich                           | Beschreibung                                                                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host-Metriken**                 | Node- und Prozessmetriken über `nestjs-otel` (CPU, Arbeitsspeicher usw.)                                                                                          |
| **Runtime-Gauge**                 | `otel_enabled` (1, wenn das SDK gestartet ist)                                                                                                                    |
| **Automatische Instrumentierung** | HTTP-Instrumentierung; genau `/health`, `/api/health` und der Metrikpfad sind ausgenommen; Werte von URL-Query-Parametern werden in exportierten Spans geschwärzt |

### Controller-spezifisch

Ist BullMQ konfiguriert, registriert der Controller **`queueNames`** für die Benachrichtigungs-Queue und stellt Gauges für die Anzahl der BullMQ-Jobs bereit (`bullmq_queue_jobs_waiting`, `active`, `delayed`, `paused`, `completed`, `failed`), gelabelt nach Queue-Name.

Fachliche Gauges (Meter `forepath.agenstra`, alle 60 Sekunden abgefragt, wenn OTEL aktiviert ist und der Prozess die HTTP-API bedient, `QUEUE_ROLE` `api` oder `all`). Jede Abfrage ersetzt die Zeitreihen eines Gauges, sodass Zeitreihen gelöschter Workspaces verschwinden. Label-Werte außerhalb einer bekannten Liste werden als `other` gemeldet.

| Gauge                      | Labels                                       | Beschreibung                                                                                                               |
| -------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `agenstra.workspaces`      | -                                            | Anzahl der Workspaces (Clients)                                                                                            |
| `agenstra.tickets`         | `client_id`, `status`                        | Anzahl der Tickets pro Workspace und Status                                                                                |
| `agenstra.knowledge_pages` | `client_id`                                  | Wissensseiten pro Workspace (Ordner werden nicht gezählt)                                                                  |
| `agenstra.chat_messages`   | `client_id`, `direction`, `interaction_kind` | Kumulierte Anzahl der Chat-Nachrichten (Ein-/Ausgabe) aus den Statistiken                                                  |
| `agenstra.chat_words`      | `client_id`, `direction`, `interaction_kind` | Kumulierte Wortanzahl                                                                                                      |
| `agenstra.chat_chars`      | `client_id`, `direction`, `interaction_kind` | Kumulierte Zeichenanzahl                                                                                                   |
| `agenstra.chat_tokens`     | `client_id`, `direction`, `token_type`       | Kumulierte Modell-Tokens (`input`, `output`, `reasoning`, `cache_read`, `cache_write`), alle Interaktionsarten             |
| `agenstra.chat_cost_usd`   | `client_id`                                  | Kumulierte Modellkosten in USD laut Provider                                                                               |
| `agenstra.filter_drops`    | `client_id`, `direction`, `filter_type`      | Von Chat-Filtern verworfene Nachrichten                                                                                    |
| `agenstra.filter_flags`    | `client_id`, `direction`, `filter_type`      | Von Filtern markierte bzw. geänderte Nachrichten                                                                           |
| `agenstra.egress_events`   | `client_id`, `kind`, `decision`              | Erfasste Egress-Ereignisse (`kind` `web`, `dns`, `network`, `guard`; `decision` `allowed`, `blocked`, `observed`, `error`) |
| `agenstra.deployment_runs` | `status`, `conclusion`                       | Deployment-Läufe (instanzweit); aktive Läufe haben `conclusion` `none`                                                     |
| `agenstra.automation_runs` | `status`                                     | Läufe der Ticket-Automatisierung (instanzweit)                                                                             |
| `agenstra.task_runs`       | `status`                                     | Aufgabenläufe von Agenten (instanzweit)                                                                                    |
| `agenstra.handoffs`        | `status`                                     | Agentenübergaben (instanzweit)                                                                                             |
| `agenstra.chat_plans`      | `status`                                     | Chat-Pläne (instanzweit)                                                                                                   |
| `agenstra.entity_events`   | `entity_type`, `event_type`                  | Erfasste Lebenszyklusereignisse von Entitäten (Statistiken, instanzweit)                                                   |

`filter_type` ist einer der Werte `message-filters-incoming`, `message-filters-outgoing`, `incoming-example`, `outgoing-example`, `bidirectional-example`, `noop`, `unknown` (der Manager hat keinen gemeldet) oder `other`.

Ereigniszähler (Meter `forepath.agenstra`, erfasst von jedem Prozess, der das Ereignis verarbeitet; aggregieren Sie mit `sum by`):

| Counter                              | Labels                                       | Beschreibung                                                                                           |
| ------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `agenstra.chat.messages`             | `client_id`, `direction`, `interaction_kind` | In den Statistiken erfasste Chat-Nachrichten                                                           |
| `agenstra.chat.filter_drops`         | `client_id`, `direction`, `filter_type`      | Von einem Chat-Filter verworfene Nachrichten                                                           |
| `agenstra.chat.filter_flags`         | `client_id`, `direction`, `filter_type`      | Von einem Chat-Filter markierte bzw. geänderte Nachrichten                                             |
| `agenstra.egress.decisions`          | `client_id`, `kind`, `decision`, `rule`      | Von den Managern übernommene Egress-Entscheidungen (um die Wiederholungsanzahl des Ereignisses erhöht) |
| `agenstra.deployment_runs.completed` | `conclusion`                                 | Deployment-Läufe, die ihren aktiven Zustand verlassen haben (`none` ohne Ergebnis)                     |
| `agenstra.automation_runs.finished`  | `status`                                     | Läufe der Ticket-Automatisierung, die einen Endstatus erreicht haben                                   |
| `agenstra.task_runs.finished`        | `status`                                     | Beendete Aufgabenläufe von Agenten (`succeeded`, `failed`)                                             |

`rule` ist eine bekannte Egress-Regel (`offline`, `deny_host`, `private_network`, `ip_literal`, `deny_url`, `not_allowlisted`, `quic`, `dns_over_tls`, `undeclared_protocol`, `guard`), `none`, wenn keine Regel gegriffen hat, oder `other`.

**Inkompatible Änderung:** Die Counter `agenstra.chat.*` tragen kein Label `agent_id` mehr (es ließ die Anzahl der Zeitreihen mit jedem Agenten wachsen). `filter_type` sowie die Egress-Labels `rule`, `kind` und `decision` werden auf die obigen Listen normalisiert. Dashboards und Alerts, die nach `agent_id` oder nach eigenen Filtertypen gruppieren, müssen angepasst werden.

### Anwendungsupdates

Registriert der Controller `UpdatesModule`, stellen gemeinsame Update-Gauges (Meter
`forepath.updates`, alle 60 Sekunden abgefragt, wenn OTEL aktiviert ist) den Aktualitätsstand von Releases
und Instanzen bereit. Die Labels enthalten immer `application_id` und `service_name`.

| Gauge                                  | Labels (zusätzlich)                                                            | Beschreibung                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `updates.info`                         | `installed_version`, `latest_version`, `update_state`, `last_check_status`     | Info-Gauge (`1`) für den prüfenden Prozess                            |
| `updates.update_available`             | -                                                                              | `1`, wenn dieser Prozess hinter der neuesten Version liegt, sonst `0` |
| `updates.instance_count`               | -                                                                              | Instanzen mit Heartbeat bzw. per Scrape erfasste Instanzen in Valkey  |
| `updates.outdated_instance_count`      | -                                                                              | Instanzen mit `update_state=update_available`                         |
| `updates.last_check_timestamp_seconds` | -                                                                              | Unix-Zeit des Abschlusses der letzten Prüfung (oder `0`, falls nie)   |
| `updates.instance_outdated`            | `instance_id`, `role`, `instance_service`, `installed_version`, `update_state` | `1`, wenn diese Instanz veraltet ist, sonst `0`                       |

Siehe **[Anwendungsupdates](./application-updates.md)**.

### Manager-spezifisch

Der Agent-Manager aktiviert die gemeinsamen Host- und Runtime-Metriken. Ist OTEL aktiviert und bedient der Prozess die HTTP-API, fragt er zusätzlich alle 60 Sekunden fachliche Gauges ab (Entsprechungen der Chat- und Filterkennzahlen des Controllers aus der lokalen Datenbank; Tickets und Workspaces gibt es nur im Controller):

| Gauge                                   | Labels              | Beschreibung                                                                                           |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------ |
| `agenstra.manager.agents`               | `agent_type`        | Agenten nach Typ                                                                                       |
| `agenstra.manager.agents.total`         | -                   | Gesamtzahl der Agenten                                                                                 |
| `agenstra.manager.agents.provisioned`   | -                   | Agenten mit gesetzter `container_id`                                                                   |
| `agenstra.manager.agents.by_isolation`  | `isolation_level`   | Agenten pro Container-Isolationsstufe (`standard`, `sandboxed`, `sandboxed-kvm`, `microvm`)            |
| `agenstra.manager.chat_sessions`        | `kind`              | Chat-Sitzungen pro Art (`primary`, `user`, `handoff`)                                                  |
| `agenstra.manager.chat_messages`        | `actor`, `filtered` | Gespeicherte Chat-Nachrichten (`user` / `agent`)                                                       |
| `agenstra.manager.chat_words`           | `actor`, `filtered` | Ungefähre Wortanzahl aus dem Nachrichtentext                                                           |
| `agenstra.manager.chat_chars`           | `actor`, `filtered` | Zeichenanzahl aus dem Nachrichtentext                                                                  |
| `agenstra.manager.filter_triggers`      | `actor`             | Als gefiltert markierte Nachrichten (der Manager unterscheidet nicht zwischen Verwerfen und Markieren) |
| `agenstra.manager.egress_guards`        | `status`            | Egress-Guards pro Status (`inactive`, `active`, `failed`)                                              |
| `agenstra.manager.egress_decisions`     | `kind`, `decision`  | Egress-Ereignisse pro Art und Entscheidung (summierte Wiederholungsanzahl)                             |
| `agenstra.manager.message_filter_rules` | -                   | An Agenten konfigurierte Nachrichtenfilterregeln                                                       |

### Gemeinsame Counter

Gemeinsame Bibliotheken erfassen Counter und Histogramme mit geringer Kardinalität auf dem Meter `forepath.shared` (keine personenbezogenen Daten in Labels). Sie erscheinen in jeder Anwendung, die die Bibliothek nutzt, sobald OTEL aktiviert ist.

| Metrik                                       | Typ        | Labels                                                     | Beschreibung                                                                                       |
| -------------------------------------------- | ---------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `notifications.events.emitted_total`         | Counter    | `app`, `event_type`, `tenant_id` (nur im Mandantenbereich) | Jedes veröffentlichte Geschäftsereignis, gezählt vor dem Abgleich mit Webhook-Endpunkten           |
| `notifications.events.published_total`       | Counter    | `channel`, `event_type`, `app`                             | Eingereihte Zustellungen pro passendem Endpunkt (`webhook`) oder E-Mail-Benachrichtigung (`email`) |
| `notifications.delivery.attempts_total`      | Counter    | `channel`, `outcome`, `http_status_class`                  | Zustellversuche per Webhook / E-Mail                                                               |
| `notifications.delivery.duration_ms`         | Histogramm | `channel`, `outcome`, `http_status_class`                  | Dauer eines Zustellversuchs                                                                        |
| `notifications.delivery.auto_disabled_total` | Counter    | `channel`                                                  | Nach wiederholten Fehlschlägen deaktivierte Webhook-Endpunkte                                      |
| `email.smtp.send_total`                      | Counter    | `outcome`                                                  | SMTP-Versand (`success`, `failed`, `disabled`)                                                     |
| `email.smtp.send_duration_ms`                | Histogramm | `outcome`                                                  | Dauer des SMTP-Versands                                                                            |
| `redis_cache.operations_total`               | Counter    | `operation`, `outcome`                                     | Cache-`get` / -`set` nach `hit`, `miss`, `error`, `disabled`                                       |
| `redis_cache.operation_duration_ms`          | Histogramm | `operation`, `outcome`                                     | Dauer der Cache-Operation                                                                          |
| `typeorm.query.slow_total`                   | Counter    | -                                                          | Abfragen über dem Schwellenwert für langsame Abfragen                                              |
| `typeorm.query.slow_duration_ms`             | Histogramm | -                                                          | Dauer langsamer Abfragen                                                                           |
| `auth.requests.total`                        | Counter    | `outcome`                                                  | Abgewiesene (`unauthorized`) authentifizierte Requests                                             |
| `origin_allowlist.rejected_total`            | Counter    | -                                                          | Von der Origin-Erlaubnisliste abgewiesene Requests                                                 |
| `rate_limit.rejected_total`                  | Counter    | -                                                          | Vom Rate Limiter abgewiesene Requests (`429`)                                                      |
| `ssrf.guard.blocked_total`                   | Counter    | `guard`, `reason`                                          | Vom SSRF-Guard blockierte ausgehende Ziele                                                         |
| `dynamic_provider.load_total`                | Counter    | `outcome`                                                  | Ladevorgänge dynamischer Provider-Plugins                                                          |
| `provisioning_geography.catalog_fetch_total` | Counter    | `provider`, `outcome`                                      | Abrufe des Standortkatalogs eines Providers                                                        |

Bei mehreren Replikaten (oder API- und Worker-Prozessen) exportiert jeder Prozess seine eigenen Counter: Aggregieren Sie mit `sum by`.

### Gauges der Aufgabenzentrale

Der Agent-Controller fragt seinen Snapshot der Aufgabenzentrale für den Instanzbereich alle `OTEL_ACTION_CENTER_INTERVAL_SECONDS` (Standard: `300`) ab und exportiert die Summen offener Aufgaben pro Gruppe (Meter `forepath.agenstra`). Exportiert werden nur Gruppensummen, nie einzelne Einträge oder deren Parameter; verschwundene Gruppen werden auf `0` zurückgesetzt.

| Gauge                          | Labels                                 | Beschreibung                                    |
| ------------------------------ | -------------------------------------- | ----------------------------------------------- |
| `agenstra.action_center.items` | `type`, `category`, `severity`, `kind` | Offene Einträge der Aufgabenzentrale pro Gruppe |

Wird nur erfasst, wenn OTEL aktiviert ist und der Prozess die HTTP-API bedient (`QUEUE_ROLE` `api` oder `all`). Jedes API-Replikat exportiert dieselben Werte: Fragen Sie mit `max by (...)` ab, nicht mit `sum`.

## Metriken der Frontend-Server

Die Express-Server der Frontends (Konsolen, Landingpages, Dokumentation) bieten denselben Hauptschalter, dieselbe Basic-Authentifizierung und `OTEL_METRICS_PATH`. Jede `docker-compose.yaml` liefert die `OTEL_*`-Variablen standardmäßig deaktiviert aus.

| Server        | Standard-Port | Fallback für den Service-Namen |
| ------------- | ------------- | ------------------------------ |
| Agent-Konsole | `4100`        | `agenstra-agent-console`       |
| Landingpage   | `4101`        | `agenstra-landingpage`         |
| Dokumentation | `4400`        | `agenstra-docs`                |

- Die Scrape-Route wird vor Security-Headern, statischen Dateien, SSR und Locale-Verarbeitung beantwortet. Sie wird daher nie gecacht oder gerendert, und die SSR-Prüfung der erlaubten Hosts greift nicht. Ist OTEL deaktiviert, fällt der Pfad an die normale Anwendung durch (SSR- oder SPA-Fallback).
- Host- und Prozessmetriken sowie `otel_enabled` wie bei den Backends (ohne automatische Instrumentierung).

| Metrik                              | Typ        | Labels                                  | Beschreibung                                      |
| ----------------------------------- | ---------- | --------------------------------------- | ------------------------------------------------- |
| `frontend.http.requests`            | Counter    | `route_group`, `status_class`, `method` | Beantwortete Requests (Meter `forepath.frontend`) |
| `frontend.http.request.duration_ms` | Histogramm | `route_group`, `status_class`, `method` | Dauer der Requests                                |

`route_group` ist einer der Werte `static`, `runtime_config` (`GET /config`), `ssr`, `index` (SPA-`index.html`) oder `other`; rohe Pfade werden nie als Labels verwendet. Scrapes des Metrikpfads werden nicht gezählt.

```bash
curl -u user:pass http://localhost:4200/otel/metrics
```

## Optionaler OTLP-Export

Setzen Sie `OTEL_EXPORTER_OTLP_ENDPOINT`, um Traces und Logs an einen OTLP-HTTP-Empfänger zu senden. Benutzername und Passwort werden bei OTLP-Requests ebenfalls als Basic-Authentifizierung gesendet. Werte von Query-Parametern in den URL-Attributen exportierter Spans (`url.full`, `http.url`, `http.target`, `url.query`) werden durch `REDACTED` ersetzt (die Namen bleiben erhalten), sodass Tokens, signierte Links und OAuth-Codes nie das Trace-Backend erreichen.

### OTLP-Push von Metriken

Ist `OTEL_EXPORTER_OTLP_ENDPOINT` gesetzt, werden Metriken zusätzlich zum Prometheus-Endpoint alle `OTEL_METRIC_EXPORT_INTERVAL` Millisekunden (Standard: `60000`) an `<endpoint>/v1/metrics` gepusht (der Pfad wird angehängt, sofern er noch nicht enthalten ist). Worker- und Scheduler-Prozesse (`QUEUE_ROLE=worker|scheduler`) haben keine HTTP-Route; über den Push lassen sich daher ihre Counter erfassen (z. B. Zustellversuche). Frontend-Server pushen auf dieselbe Weise.

## Weiterführende Dokumentation

- **[Umgebungskonfiguration](../deployment/environment-configuration.md#opentelemetry)** Referenz der Variablen
- **[Hintergrund-Jobs](../deployment/background-jobs.md)** Im Controller per Scrape erfasste BullMQ-Queues

## API-Referenz

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) `GET /otel/metrics` (Root-Server)
- [Agent Manager OpenAPI](/spec/agent-manager/openapi.yaml) `GET /otel/metrics` (Root-Server)
