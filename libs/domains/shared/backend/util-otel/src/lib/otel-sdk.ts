import {
  buildOtlpAuthHeaders,
  createOtelMetricReaders,
  getPrometheusExporter as getCorePrometheusExporter,
  registerOtelEnabledGauge,
  setPrometheusExporter,
} from '@forepath/shared/shared/util-otel-core';
import { metrics } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

import { isOtelEffectivelyEnabled, type OtelRuntimeConfig } from './otel-runtime.config';
import { isIgnoredIncomingRequestPath, RedactingSpanExporter } from './otel-span-redaction';

let nodeSdk: NodeSDK | undefined;
let sdkStarted = false;

function buildAutoInstrumentations(metricsPath: string) {
  return getNodeAutoInstrumentations({
    '@opentelemetry/instrumentation-http': {
      ignoreIncomingRequestHook: (request) => isIgnoredIncomingRequestPath(request.url, metricsPath),
    },
  });
}

export function startOtelSdk(config: OtelRuntimeConfig): void {
  if (!isOtelEffectivelyEnabled(config) || sdkStarted) {
    return;
  }

  // Prometheus pull exporter + optional OTLP metric push (OTEL_EXPORTER_OTLP_ENDPOINT) so worker-only
  // processes without an HTTP route still export their metrics.
  const { readers } = createOtelMetricReaders(config);
  const sdkOptions: ConstructorParameters<typeof NodeSDK>[0] = {
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: config.serviceName,
    }),
    metricReaders: readers,
    instrumentations: [buildAutoInstrumentations(config.metricsPath)],
  };

  if (config.otlpEndpoint) {
    const headers = buildOtlpAuthHeaders(config);

    // Query values (tokens, signed links, OAuth codes) never leave the process in span attributes.
    sdkOptions.traceExporter = new RedactingSpanExporter(
      new OTLPTraceExporter({
        url: config.otlpEndpoint,
        headers,
      }),
    );
    sdkOptions.logRecordProcessors = [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: config.otlpEndpoint,
          headers,
        }),
      }),
    ];
  }

  nodeSdk = new NodeSDK(sdkOptions);
  nodeSdk.start();
  sdkStarted = true;
  registerOtelEnabledGauge();
}

export async function shutdownOtelSdk(): Promise<void> {
  if (!nodeSdk) {
    return;
  }

  await nodeSdk.shutdown();
  nodeSdk = undefined;
  setPrometheusExporter(undefined);
  sdkStarted = false;
}

export function getPrometheusExporter(): ReturnType<typeof getCorePrometheusExporter> {
  return getCorePrometheusExporter();
}

export function getMeter(name: string) {
  return metrics.getMeter(name);
}
