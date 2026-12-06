// Shared meter (`forepath.shared`) helpers live in the framework-agnostic core lib.
export {
  httpStatusClass,
  recordSharedCounter,
  recordSharedHistogram,
  SHARED_METER_NAME,
} from '@forepath/shared/shared/util-otel-core';
