<!-- nav: OpenTelemetry -->

# OpenTelemetry

Optional Prometheus metrics and OTLP export for the Decabill billing manager. Disabled by default; enable explicitly when you have a scraper or collector in place.

## Application

| App                     | Default port | Service name fallback      |
| ----------------------- | ------------ | -------------------------- |
| Backend Billing Manager | `3200`       | `decabill-billing-manager` |

See [Environment configuration](../deployment/environment-configuration.md#opentelemetry) for variables.

## Kill switch

OpenTelemetry is **off** unless all of the following are true:

1. `OTEL_ENABLED` is exactly `true` (any other value disables the module).
2. `OTEL_USERNAME` and `OTEL_PASSWORD` are both non-empty after trim.

When disabled, no metrics route is registered, the SDK does not start, and startup logs explain why.

## Metrics endpoint

When enabled, Prometheus exposition is served at **`OTEL_METRICS_PATH`** (default **`/otel/metrics`**) on the HTTP root. **outside** the `/api` global prefix.

- **Authentication:** HTTP Basic with `OTEL_USERNAME` / `OTEL_PASSWORD`.
- **Content-Type:** `text/plain` (Prometheus exposition format).
- **Unauthenticated requests:** `401 Unauthorized`.

### Smoke checks

```bash
curl -u user:pass http://localhost:3200/otel/metrics
curl -i http://localhost:3200/otel/metrics   # expect 401
```

Replace `user:pass` with your configured credentials. If you override `OTEL_METRICS_PATH`, adjust the URL accordingly.

## Startup logs

On module init, the process logs one line:

- **Disabled:** `OpenTelemetry disabled: <reason>`
- **Enabled:** `OpenTelemetry enabled: metricsPath=/otel/metrics, serviceName=<name>, otlp=enabled|disabled`

## Metrics overview

### Shared

| Area                     | Description                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| **Host metrics**         | Node/process metrics via `nestjs-otel`                                                                                            |
| **Runtime gauge**        | `otel_enabled` (1 when the SDK started)                                                                                           |
| **Auto-instrumentation** | HTTP instrumentation; exactly `/health`, `/api/health` and the metrics path excluded; URL query values redacted in exported spans |

### Billing-specific

The billing manager registers the main BullMQ billing queue and exposes job-count gauges (`bullmq_queue_jobs_*`) per queue state, polled every 15 seconds.

Domain gauges (meter `forepath.decabill`, polled every 60 seconds when OTEL is enabled and the process serves the HTTP API, `QUEUE_ROLE` `api` or `all`). Every tenant gauge carries `tenant_id` (one series set per configured tenant). Amount gauges are in the tenant's functional currency at today's rate (label `currency`; amounts without a rate are left out); when the functional currency changes, the series of the old currency is dropped. Status gauges have one series per known status (zero-filled); unknown values are summed into `other`.

| Gauge                                            | Labels     | Description                                                                                       |
| ------------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------- |
| `decabill.invoices.open`                         | `status`   | Open/overdue invoice counts by status                                                             |
| `decabill.invoices.overdue`                      | -          | Overdue invoice count                                                                             |
| `decabill.invoices.open_total`                   | `currency` | Sum of `balance_due` on open/overdue invoices                                                     |
| `decabill.open_positions.unbilled_total`         | `currency` | Unbilled amount of all customers (same as the admin summary); recomputed at most every 15 minutes |
| `decabill.open_positions.unbilled_users`         | -          | Users with unbilled open positions                                                                |
| `decabill.subscriptions`                         | `status`   | Subscriptions by status                                                                           |
| `decabill.subscriptions.active`                  | -          | Active subscription count                                                                         |
| `decabill.customers`                             | -          | Customer profiles                                                                                 |
| `decabill.suppliers`                             | -          | Supplier profiles                                                                                 |
| `decabill.promotions.active`                     | -          | Promotions enabled and inside their redemption window                                             |
| `decabill.projects`                              | `status`   | Billing projects by status (`active` / `archived`)                                                |
| `decabill.project_tickets`                       | `status`   | Project tickets (tasks) by status                                                                 |
| `decabill.project_time.unbilled_minutes`         | -          | Unbilled project time across projects                                                             |
| `decabill.project_time.billed_minutes`           | -          | Billed project time across projects                                                               |
| `decabill.offers`                                | `status`   | Offers by status                                                                                  |
| `decabill.offers.pending_total`                  | `currency` | Gross of sent (archived) offers awaiting a response                                               |
| `decabill.payables.open`                         | -          | Open supplier invoices (issued, partially paid, overdue)                                          |
| `decabill.payables.open_total`                   | `currency` | Open balance of supplier invoices                                                                 |
| `decabill.payables.draft`                        | -          | Supplier invoice drafts                                                                           |
| `decabill.dunning.cases`                         | `status`   | Dunning cases by status                                                                           |
| `decabill.dunning.cases_due`                     | -          | Active dunning cases whose next action is due                                                     |
| `decabill.collection.cases`                      | `status`   | Collection cases by status                                                                        |
| `decabill.spooler.jobs`                          | `status`   | Spooler jobs by status                                                                            |
| `decabill.postal.letters`                        | `status`   | Postal letters by status                                                                          |
| `decabill.inventory.articles`                    | -          | Inventory articles                                                                                |
| `decabill.inventory.low_stock`                   | -          | Active articles below their minimum stock                                                         |
| `decabill.inventory.withdrawal_requests_pending` | -          | Pending withdrawal requests                                                                       |
| `decabill.inventory.lendings_open`               | -          | Open lendings                                                                                     |
| `decabill.inventory.lendings_overdue`            | -          | Overdue lendings                                                                                  |
| `decabill.inventory.warehouses`                  | -          | Warehouses                                                                                        |
| `decabill.vehicles`                              | `status`   | Vehicles by status                                                                                |
| `decabill.vehicles.maintenance_due`              | -          | Maintenance items due soon (date or odometer lead)                                                |
| `decabill.vehicles.maintenance_overdue`          | -          | Overdue maintenance items                                                                         |
| `decabill.vehicles.accidents_open`               | -          | Accidents not closed                                                                              |
| `decabill.vehicles.trips_incomplete`             | -          | Incomplete logbook trips                                                                          |
| `decabill.vehicles.travel_unbilled`              | -          | Billable business trips not billed yet                                                            |
| `decabill.cost_centers`                          | `state`    | Cost centers by state (`active`, `scheduled`, `expired`, `inactive`)                              |

Instance-wide gauge (no `tenant_id`):

| Gauge                                    | Labels | Description                                                               |
| ---------------------------------------- | ------ | ------------------------------------------------------------------------- |
| `decabill.stored_files.pending_backfill` | -      | Stored file registry rows still waiting for digest and signature backfill |

Event counters (meter `forepath.decabill`, label `tenant_id` on every counter). They are recorded by the process that handles the event, often a worker: collect worker counters with the OTLP push (see below) and aggregate with `sum by`. Labels are enums only, never customer data, document numbers or promotion codes.

| Counter                             | Labels                         | Description                                                                                                       |
| ----------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `decabill.invoices.issued`          | `document_type`                | Issued documents: `invoice`, `void_document` (cancellation), `credit_document` (partial credit)                   |
| `decabill.invoices.paid`            | `payment_source`               | Invoices settled by a payment (`auto` / `checkout`)                                                               |
| `decabill.invoices.overdue_marked`  | -                              | Invoices marked overdue                                                                                           |
| `decabill.payments`                 | `outcome`, `processor`, `mode` | Payment events (`initiated`, `succeeded`, `failed`, `canceled`) per processor type and mode (`auto` / `checkout`) |
| `decabill.offers.transitions`       | `to_status`                    | Offer status changes (`archived` = sent, `accepted`, `declined`, `revoked`, `expired`)                            |
| `decabill.dunning.notices_issued`   | `level`                        | Dunning notices issued per dunning level                                                                          |
| `decabill.collection.handovers`     | -                              | Cases handed over to a collection provider                                                                        |
| `decabill.services.suspended`       | `source`                       | Services suspended (for example after dunning)                                                                    |
| `decabill.spooler.jobs_finished`    | `outcome`                      | Spooler jobs that reached a final status (`completed`, `failed`, `cancelled`)                                     |
| `decabill.postal.letters_submitted` | `provider_type`                | Letters handed to a postal provider                                                                               |
| `decabill.promotions.redeemed`      | -                              | Promotion redemptions                                                                                             |
| `decabill.datev_exports`            | `outcome`, `scope`             | DATEV exports (`completed` / `failed`, scope `tenant` / `unified`)                                                |

There are no period revenue or expense gauges: use the statistics pages or the accounting exports for those.

### Application updates

When billing registers `UpdatesModule`, shared update gauges (meter
`forepath.updates`, polled every 60 seconds when OTEL is enabled) expose release
and instance freshness. Labels always include `application_id` and `service_name`.

| Gauge                                  | Labels (extra)                                                                 | Description                                          |
| -------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `updates.info`                         | `installed_version`, `latest_version`, `update_state`, `last_check_status`     | Info gauge (`1`) for the checking process            |
| `updates.update_available`             | -                                                                              | `1` when this process is behind latest, else `0`     |
| `updates.instance_count`               | -                                                                              | Heartbeating instances in Valkey                     |
| `updates.outdated_instance_count`      | -                                                                              | Instances with `update_state=update_available`       |
| `updates.last_check_timestamp_seconds` | -                                                                              | Unix time of last check completion (or `0` if never) |
| `updates.instance_outdated`            | `instance_id`, `role`, `instance_service`, `installed_version`, `update_state` | `1` when that instance is outdated, else `0`         |

See **[Application updates](./application-updates.md)**.

### Shared counters

Shared libraries record low-cardinality counters and histograms on meter `forepath.shared` (no personal data in labels). They appear on every app that uses the library, as soon as OTEL is enabled.

| Metric                                       | Type      | Labels                                               | Description                                                                           |
| -------------------------------------------- | --------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `notifications.events.emitted_total`         | Counter   | `app`, `event_type`, `tenant_id` (tenant scope only) | Every published business event, counted before webhook endpoint matching              |
| `notifications.events.published_total`       | Counter   | `channel`, `event_type`, `app`                       | Deliveries enqueued per matching endpoint (`webhook`) or email notification (`email`) |
| `notifications.delivery.attempts_total`      | Counter   | `channel`, `outcome`, `http_status_class`            | Webhook / email delivery attempts                                                     |
| `notifications.delivery.duration_ms`         | Histogram | `channel`, `outcome`, `http_status_class`            | Delivery attempt duration                                                             |
| `notifications.delivery.auto_disabled_total` | Counter   | `channel`                                            | Webhook endpoints disabled after repeated failures                                    |
| `email.smtp.send_total`                      | Counter   | `outcome`                                            | SMTP sends (`success`, `failed`, `disabled`)                                          |
| `email.smtp.send_duration_ms`                | Histogram | `outcome`                                            | SMTP send duration                                                                    |
| `redis_cache.operations_total`               | Counter   | `operation`, `outcome`                               | Cache `get` / `set` by `hit`, `miss`, `error`, `disabled`                             |
| `redis_cache.operation_duration_ms`          | Histogram | `operation`, `outcome`                               | Cache operation duration                                                              |
| `typeorm.query.slow_total`                   | Counter   | -                                                    | Queries over the slow-query threshold                                                 |
| `typeorm.query.slow_duration_ms`             | Histogram | -                                                    | Duration of slow queries                                                              |
| `auth.requests.total`                        | Counter   | `outcome`                                            | Rejected (`unauthorized`) authenticated requests                                      |
| `origin_allowlist.rejected_total`            | Counter   | -                                                    | Requests rejected by the origin allowlist                                             |
| `rate_limit.rejected_total`                  | Counter   | -                                                    | Requests rejected by the rate limiter (`429`)                                         |
| `ssrf.guard.blocked_total`                   | Counter   | `guard`, `reason`                                    | Outbound targets blocked by the SSRF guard                                            |
| `dynamic_provider.load_total`                | Counter   | `outcome`                                            | Dynamic provider plugin loads                                                         |
| `provisioning_geography.catalog_fetch_total` | Counter   | `provider`, `outcome`                                | Provider location catalog fetches                                                     |

With several replicas (or API + worker processes) each process exports its own counters: aggregate with `sum by`.

### Action center gauges

The billing manager polls its action center snapshot per configured tenant every `OTEL_ACTION_CENTER_INTERVAL_SECONDS` (default `300`) and exports open to-do totals per group (meter `forepath.decabill`). Only group totals are exported, never items or their parameters; groups that disappear are reset to `0`.

| Gauge                          | Labels                                              | Description                        |
| ------------------------------ | --------------------------------------------------- | ---------------------------------- |
| `decabill.action_center.items` | `type`, `category`, `severity`, `kind`, `tenant_id` | Open action center items per group |

Collected only when OTEL is enabled and the process serves the HTTP API (`QUEUE_ROLE` `api` or `all`). Every API replica exports the same values: query with `max by (...)`, not `sum`.

## Frontend server metrics

The frontend Express servers (consoles, landing pages, docs) expose the same kill switch, Basic auth and `OTEL_METRICS_PATH`. Each `docker-compose.yaml` ships the `OTEL_*` variables disabled by default.

| Server          | Default port | Service name fallback      |
| --------------- | ------------ | -------------------------- |
| Billing console | `4202`       | `decabill-billing-console` |
| Landing page    | `4200`       | `decabill-landingpage`     |
| Docs            | `4201`       | `decabill-docs`            |

- The scrape route is answered before security headers, static files, SSR and locale handling, so it is never cached or rendered and the SSR allowed-hosts check does not apply. When OTEL is disabled the path falls through to the normal app (SSR or SPA fallback).
- Host/process metrics and `otel_enabled` as on the backends (no auto-instrumentation).

| Metric                              | Type      | Labels                                  | Description                                 |
| ----------------------------------- | --------- | --------------------------------------- | ------------------------------------------- |
| `frontend.http.requests`            | Counter   | `route_group`, `status_class`, `method` | Requests served (meter `forepath.frontend`) |
| `frontend.http.request.duration_ms` | Histogram | `route_group`, `status_class`, `method` | Request duration                            |

`route_group` is one of `static`, `runtime_config` (`GET /config`), `ssr`, `index` (SPA `index.html`) or `other`; raw paths are never labels. Scrapes of the metrics path are not counted.

```bash
curl -u user:pass http://localhost:4200/otel/metrics
```

## Optional OTLP export

Set `OTEL_EXPORTER_OTLP_ENDPOINT` to send traces and logs to an OTLP HTTP receiver. The same username and password are sent as Basic auth on OTLP requests. Query parameter values in exported span URL attributes (`url.full`, `http.url`, `http.target`, `url.query`) are replaced by `REDACTED` (names are kept), so tokens, signed links and OAuth codes never reach the trace backend.

### OTLP metrics push

With `OTEL_EXPORTER_OTLP_ENDPOINT` set, metrics are also pushed every `OTEL_METRIC_EXPORT_INTERVAL` milliseconds (default `60000`) to `<endpoint>/v1/metrics` (the path is appended unless already present), in addition to the Prometheus endpoint. Worker and scheduler processes (`QUEUE_ROLE=worker|scheduler`) have no HTTP route, so the push is the way to collect their counters (for example delivery attempts). Frontend servers push the same way.

## Related documentation

- **[Environment configuration](../deployment/environment-configuration.md#opentelemetry)** Variable reference
- **[Background jobs](../deployment/background-jobs.md)** BullMQ roles and queues

## API reference

- [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml) `GET /otel/metrics` (root server)
