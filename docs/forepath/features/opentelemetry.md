# OpenTelemetry

Optional Prometheus metrics and OTLP export for the Forepath communication service. Disabled by default; enable explicitly when you have a scraper or collector in place.

## Application

| App                   | Default port | Service name fallback    |
| --------------------- | ------------ | ------------------------ |
| Backend Communication | `3300`       | `forepath-communication` |

Environment variables are documented in `.start-containers.env.example` for the communication app.

## Kill switch

OpenTelemetry is **off** unless all of the following are true:

1. `OTEL_ENABLED` is exactly `true` (any other value disables the module).
2. `OTEL_USERNAME` and `OTEL_PASSWORD` are both non-empty after trim.

When disabled, no metrics route is registered, the SDK does not start, and startup logs explain why.

## Metrics endpoint

When enabled, Prometheus exposition is served at **`OTEL_METRICS_PATH`** (default **`/otel/metrics`**) on the HTTP root — **outside** the `/api` global prefix.

- **Authentication:** HTTP Basic with `OTEL_USERNAME` / `OTEL_PASSWORD`.
- **Content-Type:** `text/plain` (Prometheus exposition format).
- **Unauthenticated requests:** `401 Unauthorized`.

### Smoke checks

```bash
curl -u user:pass http://localhost:3300/otel/metrics
curl -i http://localhost:3300/otel/metrics   # expect 401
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

### Communication-specific

| Metric                              | Description                                                                                                                                  |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `communication.chatwoot.configured` | Gauge `1` when `CHATWOOT_BASE_URL`, `CHATWOOT_API_ACCESS_TOKEN`, `CHATWOOT_ACCOUNT_ID`, and `CHATWOOT_INBOX_ID` are all valid; otherwise `0` |

Domain counters and histogram (meter `forepath.communication`). Labels are enums only: never names, emails, report text, URLs or Chatwoot ids.

| Metric                                       | Type      | Labels                                     | Description                                                                                                                                        |
| -------------------------------------------- | --------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `communication.contact_requests`             | Counter   | `outcome`                                  | Contact form submissions (`success`, `not_configured`, `chatwoot_error`)                                                                           |
| `communication.content_reports`              | Counter   | `outcome`, `report_type`, `has_attachment` | Content reports (`report_type` `dsa` / `tco`, otherwise `other`; `has_attachment` `true` when a removal order PDF was sent)                        |
| `communication.vulnerability_reports`        | Counter   | `outcome`, `product`                       | Vulnerability reports per product (`agenstra`, `decabill`, `forepath`, `shared`, `other`)                                                          |
| `communication.contact_resolution`           | Counter   | `path`                                     | How the Chatwoot contact was resolved (`existing_email`, `new_contact`, `reused_source_id`, `created_source_id`)                                   |
| `communication.captcha_rejected`             | Counter   | `form`, `reason`                           | Submissions rejected by the Turnstile captcha (`form` `contact_request`, `content_report`, `vulnerability_report`; `reason` `missing` / `invalid`) |
| `communication.chatwoot.requests`            | Counter   | `operation`, `status_class`                | Chatwoot API calls (`operation` such as `search_contacts`, `create_conversation`; `status_class` `2xx` to `5xx` or `error`)                        |
| `communication.chatwoot.request.duration_ms` | Histogram | `operation`, `status_class`                | Chatwoot API call duration                                                                                                                         |

Captcha rejections answer with the same `401` as before; the captcha is skipped outside production (`NODE_ENV` not `production`), so the counter stays at zero there.

The communication service does not register BullMQ queue metrics (no background queue in this app).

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

## Frontend server metrics

The frontend Express servers (consoles, landing pages, docs) expose the same kill switch, Basic auth and `OTEL_METRICS_PATH`. Each `docker-compose.yaml` ships the `OTEL_*` variables disabled by default.

| Server       | Default port | Service name fallback  |
| ------------ | ------------ | ---------------------- |
| Landing page | `4300`       | `forepath-landingpage` |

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

- **Library:** `libs/domains/shared/backend/util-otel/README.md`

## API reference

- [Communication Manager OpenAPI](/spec/communication-manager/openapi.yaml) — `GET /otel/metrics` (root server)
