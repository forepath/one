// Collector gating helpers live in the framework-agnostic core lib.
export {
  processServesHttpApi,
  shouldCollectOtelDbMetrics,
  type ShouldCollectOtelDbMetricsOptions,
} from '@forepath/shared/shared/util-otel-core';
