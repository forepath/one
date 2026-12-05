// Meter helpers live in the framework-agnostic core lib (shared with frontend Express servers).
export {
  clearGauge,
  getGaugeSeries,
  incrementCounter,
  recordHistogram,
  setGauge,
} from '@forepath/shared/shared/util-otel-core';
