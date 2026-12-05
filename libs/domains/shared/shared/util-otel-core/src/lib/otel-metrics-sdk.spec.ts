import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

import {
  buildOtlpAuthHeaders,
  createOtelMetricReaders,
  DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS,
  getPrometheusExporter,
  isOtelMetricsSdkStarted,
  readOtelMetricExportIntervalMs,
  resolveOtlpMetricsUrl,
  shutdownOtelMetricsSdk,
  startOtelMetricsSdk,
} from './otel-metrics-sdk';
import { resolveOtelRuntimeConfig } from './otel-runtime.config';

const enabledEnv = { OTEL_ENABLED: 'true', OTEL_USERNAME: 'otel', OTEL_PASSWORD: 'secret' };

describe('otel-metrics-sdk', () => {
  afterEach(async () => {
    await shutdownOtelMetricsSdk();
  });

  it('builds Basic auth headers for OTLP', () => {
    expect(buildOtlpAuthHeaders({ username: 'otel', password: 'secret' })).toEqual({
      Authorization: `Basic ${Buffer.from('otel:secret').toString('base64')}`,
    });
  });

  it('appends the OTLP metrics signal path once', () => {
    expect(resolveOtlpMetricsUrl('http://collector:4318')).toBe('http://collector:4318/v1/metrics');
    expect(resolveOtlpMetricsUrl('http://collector:4318/')).toBe('http://collector:4318/v1/metrics');
    expect(resolveOtlpMetricsUrl('http://collector:4318/v1/metrics')).toBe('http://collector:4318/v1/metrics');
    expect(resolveOtlpMetricsUrl('http://collector:4318/v1/traces')).toBe('http://collector:4318/v1/metrics');
    expect(resolveOtlpMetricsUrl('http://collector:4318/otlp/v1/logs/')).toBe('http://collector:4318/otlp/v1/metrics');
  });

  it('reads the export interval with a sane default', () => {
    expect(readOtelMetricExportIntervalMs({})).toBe(DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS);
    expect(readOtelMetricExportIntervalMs({ OTEL_METRIC_EXPORT_INTERVAL: '15000' })).toBe(15000);
    expect(readOtelMetricExportIntervalMs({ OTEL_METRIC_EXPORT_INTERVAL: '10' })).toBe(
      DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS,
    );
    expect(readOtelMetricExportIntervalMs({ OTEL_METRIC_EXPORT_INTERVAL: 'abc' })).toBe(
      DEFAULT_OTEL_METRIC_EXPORT_INTERVAL_MS,
    );
  });

  it('uses only the Prometheus reader without an OTLP endpoint', () => {
    const { readers, prometheusExporter, otlpMetricsUrl } = createOtelMetricReaders(
      resolveOtelRuntimeConfig(enabledEnv, 'svc'),
      {},
    );

    expect(readers).toEqual([prometheusExporter]);
    expect(otlpMetricsUrl).toBeUndefined();
    expect(getPrometheusExporter()).toBe(prometheusExporter);
  });

  it('adds a periodic OTLP push reader when OTEL_EXPORTER_OTLP_ENDPOINT is set', async () => {
    const config = resolveOtelRuntimeConfig(
      { ...enabledEnv, OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' },
      'svc',
    );
    const { readers, otlpMetricsUrl } = createOtelMetricReaders(config, {});

    expect(readers).toHaveLength(2);
    expect(readers[1]).toBeInstanceOf(PeriodicExportingMetricReader);
    expect(otlpMetricsUrl).toBe('http://collector:4318/v1/metrics');
  });

  it('does not start when the kill switch is off', () => {
    expect(startOtelMetricsSdk(resolveOtelRuntimeConfig({ OTEL_ENABLED: 'true' }, 'svc'))).toBe(false);
    expect(isOtelMetricsSdkStarted()).toBe(false);
    expect(getPrometheusExporter()).toBeUndefined();
  });

  it('starts once per process and shuts down cleanly', async () => {
    const config = resolveOtelRuntimeConfig(enabledEnv, 'svc');

    expect(startOtelMetricsSdk(config, { hostMetrics: false, env: {} })).toBe(true);
    expect(startOtelMetricsSdk(config, { hostMetrics: false, env: {} })).toBe(false);
    expect(isOtelMetricsSdkStarted()).toBe(true);
    expect(getPrometheusExporter()).toBeDefined();

    await shutdownOtelMetricsSdk();

    expect(isOtelMetricsSdkStarted()).toBe(false);
    expect(getPrometheusExporter()).toBeUndefined();
  });
});
