<!-- nav: OpenTelemetry -->

# OpenTelemetry

Optional Prometheus metrics and OTLP export for Agenstra backend apps. Disabled by default; enable explicitly when you have a scraper or collector in place.

## Applications

| App                      | Default port | Service name fallback       |
| ------------------------ | ------------ | --------------------------- |
| Backend Agent Controller | `3100`       | `agenstra-agent-controller` |
| Backend Agent Manager    | `3000`       | `agenstra-agent-manager`    |

Both apps use the shared `@forepath/shared/backend` OpenTelemetry module. See [Environment configuration](../deployment/environment-configuration.md#opentelemetry) for variables.

## Kill switch

OpenTelemetry is **off** unless all of the following are true:

1. `OTEL_ENABLED` is exactly `true` (any other value disables the module).
2. `OTEL_USERNAME` and `OTEL_PASSWORD` are both non-empty after trim.

When disabled, no metrics route is registered, the SDK does not start, and startup logs explain why (for example `OTEL_ENABLED is not exactly "true"` or missing credentials).

## Metrics endpoint

When enabled, Prometheus exposition is served at **`OTEL_METRICS_PATH`** (default **`/otel/metrics`**) on the HTTP root. **outside** the `/api` global prefix.

- **Authentication:** HTTP Basic with `OTEL_USERNAME` / `OTEL_PASSWORD`.
- **Content-Type:** `text/plain` (Prometheus exposition format).
- **Unauthenticated requests:** `401 Unauthorized`.

### Smoke checks

**Agent Controller (port 3100):**

```bash
curl -u user:pass http://localhost:3100/otel/metrics
curl -i http://localhost:3100/otel/metrics   # expect 401
```

**Agent Manager (port 3000):**

```bash
curl -u user:pass http://localhost:3000/otel/metrics
curl -i http://localhost:3000/otel/metrics   # expect 401
```

Replace `user:pass` with your configured credentials. If you override `OTEL_METRICS_PATH`, adjust the URL accordingly.

## Startup logs

On module init, the process logs one line:

- **Disabled:** `OpenTelemetry disabled: <reason>`
- **Enabled:** `OpenTelemetry enabled: metricsPath=/otel/metrics, serviceName=<name>, otlp=enabled|disabled`

`otlp=enabled` when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (traces and logs export using the same Basic auth as metrics).

## Metrics overview

### Shared (all enabled apps)

| Area                     | Description                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| **Host metrics**         | Node/process metrics via `nestjs-otel` (CPU, memory, etc.)                                                                        |
| **Runtime gauge**        | `otel_enabled` (1 when the SDK started)                                                                                           |
| **Auto-instrumentation** | HTTP instrumentation; exactly `/health`, `/api/health` and the metrics path excluded; URL query values redacted in exported spans |

### Controller-specific

When BullMQ is configured, the controller registers **`queueNames`** for the notifications queue and exposes BullMQ job-count gauges (`bullmq_queue_jobs_waiting`, `active`, `delayed`, `paused`, `completed`, `failed`) labeled by queue name.

Domain gauges (meter `forepath.agenstra`, polled every 60 seconds when OTEL is enabled and the process serves the HTTP API, `QUEUE_ROLE` `api` or `all`). Every poll replaces the series of a gauge, so series of deleted workspaces disappear. Label values outside a known list are reported as `other`.

| Gauge                      | Labels                                       | Description                                                                                                            |
| -------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `agenstra.workspaces`      | -                                            | Workspace (client) count                                                                                               |
| `agenstra.tickets`         | `client_id`, `status`                        | Ticket counts per workspace and status                                                                                 |
| `agenstra.knowledge_pages` | `client_id`                                  | Knowledge pages per workspace (folders not counted)                                                                    |
| `agenstra.chat_messages`   | `client_id`, `direction`, `interaction_kind` | Cumulative chat I/O message counts from statistics                                                                     |
| `agenstra.chat_words`      | `client_id`, `direction`, `interaction_kind` | Cumulative word counts                                                                                                 |
| `agenstra.chat_chars`      | `client_id`, `direction`, `interaction_kind` | Cumulative character counts                                                                                            |
| `agenstra.chat_tokens`     | `client_id`, `direction`, `token_type`       | Cumulative model tokens (`input`, `output`, `reasoning`, `cache_read`, `cache_write`), all interaction kinds           |
| `agenstra.chat_cost_usd`   | `client_id`                                  | Cumulative model cost in USD as reported by the provider                                                               |
| `agenstra.filter_drops`    | `client_id`, `direction`, `filter_type`      | Messages dropped by chat filters                                                                                       |
| `agenstra.filter_flags`    | `client_id`, `direction`, `filter_type`      | Messages flagged/modified by filters                                                                                   |
| `agenstra.egress_events`   | `client_id`, `kind`, `decision`              | Recorded egress events (`kind` `web`, `dns`, `network`, `guard`; `decision` `allowed`, `blocked`, `observed`, `error`) |
| `agenstra.deployment_runs` | `status`, `conclusion`                       | Deployment runs (instance-wide); active runs have `conclusion` `none`                                                  |
| `agenstra.automation_runs` | `status`                                     | Ticket automation runs (instance-wide)                                                                                 |
| `agenstra.task_runs`       | `status`                                     | Agent task runs (instance-wide)                                                                                        |
| `agenstra.handoffs`        | `status`                                     | Agent handoffs (instance-wide)                                                                                         |
| `agenstra.chat_plans`      | `status`                                     | Chat plans (instance-wide)                                                                                             |
| `agenstra.entity_events`   | `entity_type`, `event_type`                  | Recorded entity lifecycle events (statistics, instance-wide)                                                           |

`filter_type` is one of `message-filters-incoming`, `message-filters-outgoing`, `incoming-example`, `outgoing-example`, `bidirectional-example`, `noop`, `unknown` (the manager reported none) or `other`.

Event counters (meter `forepath.agenstra`, recorded by every process that handles the event; aggregate with `sum by`):

| Counter                              | Labels                                       | Description                                                                         |
| ------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------- |
| `agenstra.chat.messages`             | `client_id`, `direction`, `interaction_kind` | Chat messages recorded in statistics                                                |
| `agenstra.chat.filter_drops`         | `client_id`, `direction`, `filter_type`      | Messages dropped by a chat filter                                                   |
| `agenstra.chat.filter_flags`         | `client_id`, `direction`, `filter_type`      | Messages flagged/modified by a chat filter                                          |
| `agenstra.egress.decisions`          | `client_id`, `kind`, `decision`, `rule`      | Egress decisions ingested from the managers (incremented by the event repeat count) |
| `agenstra.deployment_runs.completed` | `conclusion`                                 | Deployment runs that left their active state (`none` without a conclusion)          |
| `agenstra.automation_runs.finished`  | `status`                                     | Ticket automation runs that reached a terminal status                               |
| `agenstra.task_runs.finished`        | `status`                                     | Agent task runs that ended (`succeeded`, `failed`)                                  |

`rule` is a known egress rule (`offline`, `deny_host`, `private_network`, `ip_literal`, `deny_url`, `not_allowlisted`, `quic`, `dns_over_tls`, `undeclared_protocol`, `guard`), `none` when no rule applied, or `other`.

**Breaking change:** the `agenstra.chat.*` counters no longer carry an `agent_id` label (it made the series count grow with every agent). `filter_type` and the egress `rule`, `kind` and `decision` labels are normalised to the lists above. Dashboards and alerts that group by `agent_id` or by custom filter types must be updated.

### Application updates

When the controller registers `UpdatesModule`, shared update gauges (meter
`forepath.updates`, polled every 60 seconds when OTEL is enabled) expose release
and instance freshness. Labels always include `application_id` and `service_name`.

| Gauge                                  | Labels (extra)                                                                 | Description                                          |
| -------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `updates.info`                         | `installed_version`, `latest_version`, `update_state`, `last_check_status`     | Info gauge (`1`) for the checking process            |
| `updates.update_available`             | -                                                                              | `1` when this process is behind latest, else `0`     |
| `updates.instance_count`               | -                                                                              | Heartbeating / scraped instances in Valkey           |
| `updates.outdated_instance_count`      | -                                                                              | Instances with `update_state=update_available`       |
| `updates.last_check_timestamp_seconds` | -                                                                              | Unix time of last check completion (or `0` if never) |
| `updates.instance_outdated`            | `instance_id`, `role`, `instance_service`, `installed_version`, `update_state` | `1` when that instance is outdated, else `0`         |

See **[Application updates](./application-updates.md)**.

### Manager-specific

The agent manager enables shared host and runtime metrics. When OTEL is enabled and the process serves the HTTP API, it also polls domain gauges every 60 seconds (local DB equivalents of the controller chat/filter surface; tickets/workspaces live on the controller only):

| Gauge                                   | Labels              | Description                                                                                |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------ |
| `agenstra.manager.agents`               | `agent_type`        | Agents by type                                                                             |
| `agenstra.manager.agents.total`         | -                   | Total agent count                                                                          |
| `agenstra.manager.agents.provisioned`   | -                   | Agents with a non-null `container_id`                                                      |
| `agenstra.manager.agents.by_isolation`  | `isolation_level`   | Agents per container isolation level (`standard`, `sandboxed`, `sandboxed-kvm`, `microvm`) |
| `agenstra.manager.chat_sessions`        | `kind`              | Chat sessions per kind (`primary`, `user`, `handoff`)                                      |
| `agenstra.manager.chat_messages`        | `actor`, `filtered` | Persisted chat messages (`user` / `agent`)                                                 |
| `agenstra.manager.chat_words`           | `actor`, `filtered` | Approximate word counts from message text                                                  |
| `agenstra.manager.chat_chars`           | `actor`, `filtered` | Character counts from message text                                                         |
| `agenstra.manager.filter_triggers`      | `actor`             | Messages marked filtered (manager has no drop/flag split)                                  |
| `agenstra.manager.egress_guards`        | `status`            | Egress guards per status (`inactive`, `active`, `failed`)                                  |
| `agenstra.manager.egress_decisions`     | `kind`, `decision`  | Egress events per kind and decision (summed repeat counts)                                 |
| `agenstra.manager.message_filter_rules` | -                   | Message filter rules configured on agents                                                  |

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

The agent controller polls its action center snapshot for the instance scope every `OTEL_ACTION_CENTER_INTERVAL_SECONDS` (default `300`) and exports open to-do totals per group (meter `forepath.agenstra`). Only group totals are exported, never items or their parameters; groups that disappear are reset to `0`.

| Gauge                          | Labels                                 | Description                        |
| ------------------------------ | -------------------------------------- | ---------------------------------- |
| `agenstra.action_center.items` | `type`, `category`, `severity`, `kind` | Open action center items per group |

Collected only when OTEL is enabled and the process serves the HTTP API (`QUEUE_ROLE` `api` or `all`). Every API replica exports the same values: query with `max by (...)`, not `sum`.

## Frontend server metrics

The frontend Express servers (consoles, landing pages, docs) expose the same kill switch, Basic auth and `OTEL_METRICS_PATH`. Each `docker-compose.yaml` ships the `OTEL_*` variables disabled by default.

| Server        | Default port | Service name fallback    |
| ------------- | ------------ | ------------------------ |
| Agent console | `4100`       | `agenstra-agent-console` |
| Landing page  | `4101`       | `agenstra-landingpage`   |
| Docs          | `4400`       | `agenstra-docs`          |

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
- **[Background jobs](../deployment/background-jobs.md)** BullMQ queues scraped on the controller

## API reference

- [Agent Controller OpenAPI](/spec/agent-controller/openapi.yaml) `GET /otel/metrics` (root server)
- [Agent Manager OpenAPI](/spec/agent-manager/openapi.yaml) `GET /otel/metrics` (root server)
