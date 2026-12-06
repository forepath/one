import { metrics } from '@opentelemetry/api';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { HostMetrics } from '@opentelemetry/host-metrics';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { MeterProvider, PeriodicExportingMetricReader, type IMetricReader } from '@opentelemetry/sdk-metrics';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

import { isOtelEffectivelyEnabled, type OtelRuntimeConfig } from './otel-runtime.config';

export const OTEL_METER_NAME = 'forepath.otel';

/** Default OTLP metric push interval (ms) when `OTEL_METRIC_EXPORT_INTERVAL` is unset or invalid. */
export const DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS = 60_000;

interface OtelCoreState {
  prometheusExporter?: PrometheusExporter;
  meterProvider?: MeterProvider;
  hostMetrics?: HostMetrics;
  metricsSdkStarted: boolean;
  enabledGaugeRegistered: boolean;
}

// Process-wide state on globalThis: frontend servers load several bundles (delegating front + locale SSR apps),
// each with its own copy of this module; they must share one exporter and one meter provider.
const STATE_KEY = Symbol.for('forepath.otel.core.state');

function getState(): OtelCoreState {
  const holder = globalThis as unknown as Record<symbol, OtelCoreState | undefined>;
  let state = holder[STATE_KEY];

  if (!state) {
    state = { metricsSdkStarted: false, enabledGaugeRegistered: false };
    holder[STATE_KEY] = state;
  }

  return state;
}

export function buildOtlpAuthHeaders(config: Pick<OtelRuntimeConfig, 'username' | 'password'>): Record<string, string> {
  return {
    Authorization: `Basic ${Buffer.from(`${config.username}:${config.password}`).toString('base64')}`,
  };
}

/**
 * OTLP HTTP metrics URL for `OTEL_EXPORTER_OTLP_ENDPOINT`: appends `/v1/metrics` (OTLP signal path) to the base.
 * Traces and logs use the variable verbatim, so an endpoint that already names a signal path (`/v1/traces`,
 * `/v1/logs`, `/v1/metrics`) is reduced to its base first.
 */
export function resolveOtlpMetricsUrl(endpoint: string): string {
  const base = stripTrailingSlashes(endpoint.trim()).replace(/\/v1\/(?:traces|logs|metrics)$/, '');

  return `${base}/v1/metrics`;
}

export function readOtelMetricExportIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env['OTEL_METRIC_EXPORT_INTERVAL']?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;

  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS;
}

export interface OtelMetricReaders {
  prometheusExporter: PrometheusExporter;
  /** Prometheus pull reader first, then the optional OTLP push reader. */
  readers: IMetricReader[];
  otlpMetricsUrl?: string;
}

/**
 * Builds the metric readers for an enabled config: always a Prometheus pull exporter (served on
 * `OTEL_METRICS_PATH` by the app), plus a periodic OTLP HTTP push reader when
 * `OTEL_EXPORTER_OTLP_ENDPOINT` is set (same Basic auth as traces/logs). The push reader lets
 * worker-only processes without an HTTP route export their metrics.
 *
 * The Prometheus exporter becomes the process-wide exporter returned by `getPrometheusExporter()`.
 */
export function createOtelMetricReaders(
  config: OtelRuntimeConfig,
  env: NodeJS.ProcessEnv = process.env,
): OtelMetricReaders {
  const prometheusExporter = new PrometheusExporter({ preventServerStart: true });
  const readers: IMetricReader[] = [prometheusExporter];
  let otlpMetricsUrl: string | undefined;

  if (config.otlpEndpoint) {
    otlpMetricsUrl = resolveOtlpMetricsUrl(config.otlpEndpoint);
    readers.push(
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
          url: otlpMetricsUrl,
          headers: buildOtlpAuthHeaders(config),
        }),
        exportIntervalMillis: readOtelMetricExportIntervalMs(env),
      }),
    );
  }

  getState().prometheusExporter = prometheusExporter;

  return { prometheusExporter, readers, otlpMetricsUrl };
}

export function getPrometheusExporter(): PrometheusExporter | undefined {
  return getState().prometheusExporter;
}

export function setPrometheusExporter(exporter: PrometheusExporter | undefined): void {
  getState().prometheusExporter = exporter;
}

/** Registers the `otel_enabled` gauge (always 1) once per process. */
export function registerOtelEnabledGauge(): void {
  const state = getState();

  if (state.enabledGaugeRegistered) {
    return;
  }

  state.enabledGaugeRegistered = true;
  metrics
    .getMeter(OTEL_METER_NAME)
    .createObservableGauge('otel_enabled', {
      description: 'Whether OpenTelemetry is enabled (1 when started)',
    })
    .addCallback((observer) => {
      observer.observe(1);
    });
}

export interface StartOtelMetricsSdkOptions {
  /** Host/process metrics (CPU, memory, network) like the backends' nestjs-otel `hostMetrics`. Default true. */
  hostMetrics?: boolean;
  env?: NodeJS.ProcessEnv;
}

/**
 * Metrics-only SDK for processes without the Node auto-instrumentation SDK (frontend Express servers).
 * Registers a global MeterProvider with the Prometheus (+ optional OTLP push) readers, host metrics and
 * the `otel_enabled` gauge. Idempotent per process; no-op when the kill switch is off.
 *
 * @returns true when this call started the SDK
 */
export function startOtelMetricsSdk(config: OtelRuntimeConfig, options: StartOtelMetricsSdkOptions = {}): boolean {
  const state = getState();

  if (!isOtelEffectivelyEnabled(config) || state.metricsSdkStarted) {
    return false;
  }

  const { readers } = createOtelMetricReaders(config, options.env);
  const meterProvider = new MeterProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: config.serviceName,
    }),
    readers,
  });

  metrics.setGlobalMeterProvider(meterProvider);
  state.meterProvider = meterProvider;
  state.metricsSdkStarted = true;

  if (options.hostMetrics !== false) {
    const hostMetrics = new HostMetrics({ meterProvider, name: 'host-metrics' });

    hostMetrics.start();
    state.hostMetrics = hostMetrics;
  }

  registerOtelEnabledGauge();

  return true;
}

export function isOtelMetricsSdkStarted(): boolean {
  return getState().metricsSdkStarted;
}

export async function shutdownOtelMetricsSdk(): Promise<void> {
  const state = getState();
  const meterProvider = state.meterProvider;

  state.meterProvider = undefined;
  state.hostMetrics = undefined;
  state.prometheusExporter = undefined;
  state.metricsSdkStarted = false;
  state.enabledGaugeRegistered = false;

  if (meterProvider) {
    await meterProvider.shutdown();
    metrics.disable();
  }
}

/**
 * `value` without trailing `/` characters. A loop instead of `/\/+$/`, which backtracks quadratically on untrusted input
 * with many slashes (request paths).
 */
function stripTrailingSlashes(value: string): string {
  let end = value.length;

  while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
    end--;
  }

  return value.slice(0, end);
}
