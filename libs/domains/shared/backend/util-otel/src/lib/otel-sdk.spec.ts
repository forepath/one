const nodeSdkInstances: Array<{ options: Record<string, unknown>; start: jest.Mock; shutdown: jest.Mock }> = [];

jest.mock('@opentelemetry/sdk-node', () => ({
  NodeSDK: jest.fn().mockImplementation((options: Record<string, unknown>) => {
    const instance = { options, start: jest.fn(), shutdown: jest.fn().mockResolvedValue(undefined) };

    nodeSdkInstances.push(instance);

    return instance;
  }),
}));

jest.mock('@opentelemetry/auto-instrumentations-node', () => ({
  getNodeAutoInstrumentations: jest.fn(() => []),
}));

import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { PrometheusExporter } from '@opentelemetry/exporter-prometheus';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

import { resolveOtelRuntimeConfig } from './otel-runtime.config';
import { getPrometheusExporter, shutdownOtelSdk, startOtelSdk } from './otel-sdk';
import { RedactingSpanExporter } from './otel-span-redaction';

const enabledEnv = { OTEL_ENABLED: 'true', OTEL_USERNAME: 'otel', OTEL_PASSWORD: 'secret' };

describe('otel-sdk', () => {
  afterEach(async () => {
    await shutdownOtelSdk();
    nodeSdkInstances.length = 0;
  });

  it('does nothing when disabled', () => {
    startOtelSdk(resolveOtelRuntimeConfig({}, 'svc'));

    expect(nodeSdkInstances).toHaveLength(0);
    expect(getPrometheusExporter()).toBeUndefined();
  });

  it('registers only the Prometheus reader without an OTLP endpoint', () => {
    startOtelSdk(resolveOtelRuntimeConfig(enabledEnv, 'svc'));

    const readers = nodeSdkInstances[0].options['metricReaders'] as unknown[];

    expect(readers).toHaveLength(1);
    expect(readers[0]).toBeInstanceOf(PrometheusExporter);
    expect(getPrometheusExporter()).toBe(readers[0]);
    expect(nodeSdkInstances[0].options['traceExporter']).toBeUndefined();
  });

  it('adds OTLP metric push next to traces and logs when OTEL_EXPORTER_OTLP_ENDPOINT is set', async () => {
    startOtelSdk(
      resolveOtelRuntimeConfig({ ...enabledEnv, OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318' }, 'svc'),
    );

    const options = nodeSdkInstances[0].options;
    const readers = options['metricReaders'] as unknown[];

    expect(readers).toHaveLength(2);
    expect(readers[0]).toBeInstanceOf(PrometheusExporter);
    expect(readers[1]).toBeInstanceOf(PeriodicExportingMetricReader);
    expect(options['traceExporter']).toBeInstanceOf(RedactingSpanExporter);
    expect(options['logRecordProcessors']).toHaveLength(1);

    await shutdownOtelSdk();

    expect(getPrometheusExporter()).toBeUndefined();
  });

  it('ignores only the exact health and metrics paths in the http instrumentation', () => {
    startOtelSdk(resolveOtelRuntimeConfig(enabledEnv, 'svc'));

    const config = (getNodeAutoInstrumentations as jest.Mock).mock.calls.at(-1)?.[0] as Record<
      string,
      { ignoreIncomingRequestHook: (request: { url?: string }) => boolean }
    >;
    const ignore = config['@opentelemetry/instrumentation-http'].ignoreIncomingRequestHook;

    expect(ignore({ url: '/api/health' })).toBe(true);
    expect(ignore({ url: '/api/clients/health-report' })).toBe(false);
  });

  it('starts only once', () => {
    const config = resolveOtelRuntimeConfig(enabledEnv, 'svc');

    startOtelSdk(config);
    startOtelSdk(config);

    expect(nodeSdkInstances).toHaveLength(1);
    expect(nodeSdkInstances[0].start).toHaveBeenCalledTimes(1);
  });
});
