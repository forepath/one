import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

export function isPlainJsonObject(value: unknown): value is JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
