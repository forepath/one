# shared-backend-util-otel

Shared OpenTelemetry runtime configuration, SDK bootstrap, Prometheus metrics exposure, and BullMQ queue metrics for NestJS backend apps.

The framework-agnostic parts (runtime config + kill switch, Basic auth check, metric readers, meter helpers, shared meter) live in [`@forepath/shared/shared/util-otel-core`](../../shared/util-otel-core/README.md) and are re-exported here unchanged, so backend imports stay the same. Frontend Express servers use the core lib through `@forepath/shared/frontend/util-express-server` (see [Frontend servers](#frontend-servers)).

## Quick start

Import `OpenTelemetryModule` from `@forepath/shared/backend` and register it in a Nest module. Wire the app bootstrap to exclude the metrics path from the global `/api` prefix.

```typescript
import { OpenTelemetryModule, getOtelMetricsGlobalPrefixExcludes } from '@forepath/shared/backend/util-otel';
import { Module } from '@nestjs/common';

export const myOtelModule = OpenTelemetryModule.register({
  applicationId: 'my-service',
  // optional: override OTEL_SERVICE_NAME fallback
  serviceName: 'my-service',
  // optional: BullMQ job-count gauges (import collector from util-otel/bullmq)
  // queueNames: ['my-queue'],
  // extraProviders: [BullMqOtelMetricsCollector],
  // optional: domain-specific gauges/counters at startup
  registerDomainMetrics: (getMeter) => {
    getMeter('my.domain').createCounter('my.events').add(0);
  },
});

@Module({
  imports: [myOtelModule],
  exports: [myOtelModule],
})
export class MyOtelModule {}
```

In `main.ts`, pass `getOtelMetricsGlobalPrefixExcludes()` to `setGlobalPrefix` so `/otel/metrics` stays on the HTTP root:

```typescript
app.setGlobalPrefix('api', {
  exclude: getOtelMetricsGlobalPrefixExcludes(),
});
```

## Kill switch

OpenTelemetry is disabled unless **both** conditions hold:

1. `OTEL_ENABLED` is exactly `true`
2. `OTEL_USERNAME` and `OTEL_PASSWORD` are non-empty after trim

When disabled, `OpenTelemetryModule.register()` returns an empty module (no providers, no metrics route).

## Environment variables

| Variable                          | Description                                                                          |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `OTEL_ENABLED`                    | Must be exactly `true` to enable                                                     |
| `OTEL_USERNAME` / `OTEL_PASSWORD` | HTTP Basic auth for the metrics scrape endpoint (both required when enabled)         |
| `OTEL_METRICS_PATH`               | Prometheus scrape path on the HTTP root (default `/otel/metrics`)                    |
| `OTEL_SERVICE_NAME`               | Service name resource attribute (falls back to `applicationId` from module options)  |
| `OTEL_EXPORTER_OTLP_ENDPOINT`     | Optional OTLP HTTP endpoint for traces, logs and metrics push (uses same Basic auth) |
| `OTEL_METRIC_EXPORT_INTERVAL`     | OTLP metrics push interval in ms (default `60000`)                                   |

Example (disabled by default):

```env
OTEL_ENABLED=false
OTEL_USERNAME=
OTEL_PASSWORD=
# OTEL_METRICS_PATH=/otel/metrics
# OTEL_SERVICE_NAME=
# OTEL_EXPORTER_OTLP_ENDPOINT=
# OTEL_METRIC_EXPORT_INTERVAL=60000
```

## Metrics endpoint

When enabled, an Express route is registered at `OTEL_METRICS_PATH` with HTTP Basic auth middleware. Scrapers receive Prometheus text exposition (`text/plain`). Unauthenticated requests get `401`.

Workers and schedulers that bootstrap with `NestFactory.createApplicationContext` (no HTTP adapter) skip this route registration and keep running. Set `OTEL_EXPORTER_OTLP_ENDPOINT` to collect their metrics via OTLP push (see below); otherwise scrape the HTTP API process.

## OTLP metrics push

When `OTEL_EXPORTER_OTLP_ENDPOINT` is set, `startOtelSdk()` adds a `PeriodicExportingMetricReader` with the OTLP HTTP metric exporter (`@opentelemetry/exporter-metrics-otlp-http`) next to the Prometheus reader. It posts to `<endpoint>/v1/metrics` (appended unless present) every `OTEL_METRIC_EXPORT_INTERVAL` ms with the same Basic auth headers as traces and logs. Worker-only processes (`QUEUE_ROLE=worker`) export their counters this way.

## Multiple replicas and worker processes

- Counters are per process: aggregate with `sum by (...)`.
- Polled gauges (domain collectors, action center) repeat the same value on every API replica: aggregate with `max by (...)`.
- DB-backed collectors should only poll in processes that serve the HTTP API: gate them with `shouldCollectOtelDbMetrics()` (OTEL enabled and `QUEUE_ROLE` `api`/`all`/unset).

## Gauge series reset

`setGauge(meter, name, value, attrs)` keeps the last value per attribute set until it is overwritten. Collectors drop stale series with `clearGauge(meter, name)` (all series) or `clearGauge(meter, name, attrs)` (one series); the instrument stays registered.

Startup logs (via `OtelSdkBootstrap`):

- Disabled: `OpenTelemetry disabled: <reason>`
- Enabled: `OpenTelemetry enabled: metricsPath=..., serviceName=..., otlp=enabled|disabled`

## Exports

- `OpenTelemetryModule.register()` — Nest dynamic module with kill-switch via `OTEL_ENABLED`
- `resolveOtelRuntimeConfig()` / `isOtelEffectivelyEnabled()` — env-driven config
- `getOtelMetricsGlobalPrefixExcludes()` — exclude metrics path from Nest global prefix
- `startOtelSdk()` / `shutdownOtelSdk()` — NodeSDK lifecycle
- `incrementCounter()` / `recordHistogram()` / `setGauge()` / `clearGauge()` — metric helpers
- `shouldCollectOtelDbMetrics()` — gate for DB-polling collectors (OTEL enabled + HTTP API process)
- `recordSharedCounter()` / `recordSharedHistogram()` / `httpStatusClass()` — shared meter `forepath.shared`
- `@forepath/shared/backend/util-otel/metrics` — lightweight meters, shared meter and collector gating for shared libs (no Nest/BullMQ)
- `@forepath/shared/backend/util-otel/bullmq` — `BullMqOtelMetricsCollector` (register via `extraProviders` + `queueNames`)

## Shared vs domain metrics

**Shared (when enabled):**

- Host/process metrics via `nestjs-otel`
- `otel_enabled` gauge when the SDK starts
- HTTP auto-instrumentation (health and metrics paths ignored)
- BullMQ job-count gauges when `queueNames` + `BullMqOtelMetricsCollector` (`util-otel/bullmq`) are registered

**Domain (via `registerDomainMetrics` or app collectors):**

- Apps pass a callback to register custom meters at startup (for example Chatwoot configuration gauge on the communication service)
- Product collectors poll gauges with `setGauge` (billing, agenstra, application updates via `UpdatesMetricsCollector` in `@forepath/shared/backend/feature-updates`)

## Shared counters (`forepath.shared`)

Recorded by shared libraries via `recordSharedCounter` / `recordSharedHistogram`. Labels are low-cardinality and never contain personal data.

| Metric                                       | Type      | Labels                                               | Source                                                             |
| -------------------------------------------- | --------- | ---------------------------------------------------- | ------------------------------------------------------------------ |
| `notifications.events.emitted_total`         | Counter   | `app`, `event_type`, `tenant_id` (tenant scope only) | `NotificationDispatcherService.publish` (before endpoint matching) |
| `notifications.events.published_total`       | Counter   | `channel`, `event_type`, `app`                       | Webhook dispatcher (per matching endpoint), email dispatcher       |
| `notifications.delivery.attempts_total`      | Counter   | `channel`, `outcome`, `http_status_class`            | Webhook / email delivery                                           |
| `notifications.delivery.duration_ms`         | Histogram | `channel`, `outcome`, `http_status_class`            | Webhook / email delivery                                           |
| `notifications.delivery.auto_disabled_total` | Counter   | `channel`                                            | Webhook delivery                                                   |
| `email.smtp.send_total`                      | Counter   | `outcome`                                            | `util-email`                                                       |
| `email.smtp.send_duration_ms`                | Histogram | `outcome`                                            | `util-email`                                                       |
| `redis_cache.operations_total`               | Counter   | `operation`, `outcome`                               | `util-redis-cache`                                                 |
| `redis_cache.operation_duration_ms`          | Histogram | `operation`, `outcome`                               | `util-redis-cache`                                                 |
| `typeorm.query.slow_total`                   | Counter   | -                                                    | `util-http-context` TypeORM logger                                 |
| `typeorm.query.slow_duration_ms`             | Histogram | -                                                    | `util-http-context` TypeORM logger                                 |
| `auth.requests.total`                        | Counter   | `outcome`                                            | Identity hybrid / OIDC guards                                      |
| `origin_allowlist.rejected_total`            | Counter   | -                                                    | Identity origin allowlist middleware                               |
| `rate_limit.rejected_total`                  | Counter   | -                                                    | `CountingThrottlerGuard` (incl. `BullBoardSkippingThrottlerGuard`) |
| `ssrf.guard.blocked_total`                   | Counter   | `guard`, `reason`                                    | `util-webhook` endpoint security                                   |
| `dynamic_provider.load_total`                | Counter   | `outcome`                                            | `util-dynamic-provider-registry`                                   |
| `provisioning_geography.catalog_fetch_total` | Counter   | `provider`, `outcome`                                | `util-provisioning-geography`                                      |

## Frontend servers

`@forepath/shared/frontend/util-express-server` exposes `registerOtelMetrics(app, { applicationId })` (consoles) and wires the same into `createSsrExpressApp` / `createDocsServer` (`otelApplicationId`) and `createDelegatingServer` (`otelApplicationId`). Behind the same kill switch it:

- starts the metrics-only SDK from the core lib (Prometheus + optional OTLP push, host metrics, `otel_enabled`), once per process;
- answers `OTEL_METRICS_PATH` with Basic auth before security headers, static files, SSR and locale handling (never cached, no SSR allowed-hosts check); when disabled the path falls through to the app;
- records `frontend.http.requests` (counter) and `frontend.http.request.duration_ms` (histogram) on meter `forepath.frontend` with labels `route_group` (`static`, `runtime_config`, `ssr`, `index`, `other`), `status_class` and `method`. The delegating front records each request once; locale SSR apps skip already-recorded requests.

The esbuild delegating-server bundles (ESM) need a `require` shim banner for the CommonJS OpenTelemetry packages; see the `build-delegating-server` targets.

## Tests

`nx run shared-backend-util-otel:test`

## Related documentation

- `docs/agenstra/en/features/opentelemetry.md`
- `docs/decabill/en/features/opentelemetry.md`
- `docs/forepath/features/opentelemetry.md`
