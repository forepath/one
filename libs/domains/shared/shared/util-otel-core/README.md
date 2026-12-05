# shared-shared-util-otel-core

Framework-agnostic OpenTelemetry core shared by the NestJS backends (`@forepath/shared/backend/util-otel`) and the frontend Express servers (`@forepath/shared/frontend/util-express-server`). Tags `domain:shared`, `scope:shared`, `type:util`, so frontend and backend libs may both depend on it. No Nest, Express or BullMQ imports.

## Contents

| Area                               | Exports                                                                                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime config + kill switch       | `resolveOtelRuntimeConfig()`, `isOtelEffectivelyEnabled()`, `readOtelAuthConfig()`, `readOtelMetricsPath()`                                                                                          |
| Basic auth (constant-time compare) | `isOtelBasicAuthAuthorized()`, `parseOtelBasicAuthHeader()`, `safeEqualOtelSecret()`, `OTEL_BASIC_AUTH_CHALLENGE`                                                                                    |
| Metric readers                     | `createOtelMetricReaders()` (Prometheus pull + optional periodic OTLP HTTP push), `buildOtlpAuthHeaders()`, `resolveOtlpMetricsUrl()`, `readOtelMetricExportIntervalMs()`, `getPrometheusExporter()` |
| Metrics-only SDK                   | `startOtelMetricsSdk()` / `shutdownOtelMetricsSdk()` (global MeterProvider, host metrics, `otel_enabled` gauge; for processes without the Node auto-instrumentation SDK)                             |
| Scrape handler                     | `serveOtelMetricsRequest()` (plain `node:http`; 401 without credentials), `isOtelMetricsRequestPath()`                                                                                               |
| Meter helpers                      | `incrementCounter()`, `recordHistogram()`, `setGauge()`, `clearGauge()`, `getGaugeSeries()`                                                                                                          |
| Shared meter                       | `SHARED_METER_NAME` (`forepath.shared`), `recordSharedCounter()`, `recordSharedHistogram()`, `httpStatusClass()`                                                                                     |
| Collector gating                   | `shouldCollectOtelDbMetrics()`, `processServesHttpApi()`                                                                                                                                             |

## Kill switch

Everything stays off unless `OTEL_ENABLED` is exactly `true` and both `OTEL_USERNAME` and `OTEL_PASSWORD` are non-empty after trim. `startOtelMetricsSdk()` and `createOtelMetricReaders()` callers must check `isOtelEffectivelyEnabled()` (the SDK start does).

## Process-wide state

The Prometheus exporter and the metrics-only SDK state live on `globalThis` (`Symbol.for('forepath.otel.core.state')`). Frontend servers load several bundles in one process (delegating front plus one SSR bundle per locale), each with its own copy of this lib; they share one exporter and one MeterProvider.

## Rules

- Labels must be low-cardinality and free of personal data (ids of configured tenants are fine; user ids, emails, names, paths are not).
- Create instruments only after the SDK started: the OpenTelemetry metrics API has no proxy provider, so instruments created earlier stay no-op.

## Tests

`npx jest -c libs/domains/shared/shared/util-otel-core/jest.config.cts`

See `libs/domains/shared/backend/util-otel/README.md` for the backend module and the metric catalogue.
