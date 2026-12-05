// Runtime config + kill switch live in the framework-agnostic core lib (shared with frontend Express servers).
export {
  isOtelEffectivelyEnabled,
  readOtelAuthConfig,
  readOtelMetricsPath,
  resolveOtelRuntimeConfig,
  type OtelAuthCredentials,
  type OtelRuntimeConfig,
} from '@forepath/shared/shared/util-otel-core';
