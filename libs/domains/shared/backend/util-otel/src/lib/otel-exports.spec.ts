import * as otel from '../index';
import * as metricsEntry from '../metrics';

describe('util-otel public API', () => {
  it('keeps the existing exports and adds clearGauge + collector gating on both entries', () => {
    for (const entry of [otel, metricsEntry]) {
      expect(typeof entry.incrementCounter).toBe('function');
      expect(typeof entry.recordHistogram).toBe('function');
      expect(typeof entry.setGauge).toBe('function');
      expect(typeof entry.clearGauge).toBe('function');
      expect(typeof entry.recordSharedCounter).toBe('function');
      expect(typeof entry.recordSharedHistogram).toBe('function');
      expect(typeof entry.httpStatusClass).toBe('function');
      expect(typeof entry.shouldCollectOtelDbMetrics).toBe('function');
      expect(entry.SHARED_METER_NAME).toBe('forepath.shared');
    }

    expect(typeof otel.resolveOtelRuntimeConfig).toBe('function');
    expect(typeof otel.isOtelEffectivelyEnabled).toBe('function');
    expect(typeof otel.createOtelBasicAuthMiddleware).toBe('function');
    expect(typeof otel.getPrometheusExporter).toBe('function');
    expect(typeof otel.startOtelSdk).toBe('function');
    expect(typeof otel.OpenTelemetryModule).toBe('function');
  });
});
