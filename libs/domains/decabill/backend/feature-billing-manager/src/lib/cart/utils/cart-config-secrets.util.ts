import { CART_SECRET_PLACEHOLDER } from '../constants/cart.constants';

/** Keys whose values are secrets anywhere in a plan configuration (client secrets, passwords, tokens, keys). */
const SECRET_KEY_PATTERN = /secret|password|passphrase|token|private.?key|api.?key|auth.?code|credential/i;
/** Objects whose every value is treated as secret (custom cloud-init environment values). */
const SECRET_CONTAINER_KEYS = new Set(['env']);

type Json = unknown;

/** Keys that could reach an object's prototype; never taken over from client configurations. */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: Json): value is Record<string, Json> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function maskValue(value: Json, secret: boolean): Json {
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        maskValue(child, secret || SECRET_KEY_PATTERN.test(key) || SECRET_CONTAINER_KEYS.has(key)),
      ]),
    );
  }

  if (Array.isArray(value)) {
    return value.map((child) => maskValue(child, secret));
  }

  return secret && typeof value === 'string' && value !== '' ? CART_SECRET_PLACEHOLDER : value;
}

/** Plan configuration for API responses: secret string values replaced by {@link CART_SECRET_PLACEHOLDER}. */
export function maskCartRequestedConfig(config: Record<string, unknown> | null | undefined): Record<string, unknown> {
  return (maskValue(config ?? {}, false) as Record<string, unknown>) ?? {};
}

/** Add-on configurations for API responses: every non-empty value is replaced (they may hold credentials). */
export function maskCartAddonConfigs(
  configs: Record<string, Record<string, string>> | null | undefined,
): Record<string, Record<string, string>> {
  return Object.fromEntries(
    Object.entries(configs ?? {}).map(([addonId, values]) => [
      addonId,
      Object.fromEntries(
        Object.entries(values ?? {}).map(([key, value]) => [key, value ? CART_SECRET_PLACEHOLDER : value]),
      ),
    ]),
  );
}

function restoreValue(incoming: Json, stored: Json): Json {
  if (incoming === CART_SECRET_PLACEHOLDER) {
    // The placeholder only stands for a value the line already has; anything else is dropped.
    return typeof stored === 'string' ? stored : undefined;
  }

  if (isPlainObject(incoming)) {
    const storedObject = isPlainObject(stored) ? stored : {};
    const entries: Array<[string, Json]> = [];

    for (const [key, child] of Object.entries(incoming)) {
      // Client keys never reach an object's prototype: unsafe keys are dropped, stored values are own properties
      // only, and the result is built from entries (defined, never assigned through a setter).
      if (UNSAFE_KEYS.has(key)) {
        continue;
      }

      const restored = restoreValue(child, Object.hasOwn(storedObject, key) ? storedObject[key] : undefined);

      if (restored !== undefined) {
        entries.push([key, restored]);
      }
    }

    return Object.fromEntries(entries);
  }

  if (Array.isArray(incoming)) {
    const storedArray = Array.isArray(stored) ? stored : [];

    return incoming.map((child, index) => restoreValue(child, storedArray[index])).filter((v) => v !== undefined);
  }

  return incoming;
}

/**
 * Configuration sent on an update with placeholders replaced by the stored values (same path). A placeholder without
 * a stored value at its path is dropped, so a placeholder can never end up in an order.
 */
export function restoreCartRequestedConfig(
  incoming: Record<string, unknown> | null | undefined,
  stored: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return (restoreValue(incoming ?? {}, stored ?? {}) as Record<string, unknown>) ?? {};
}

export function restoreCartAddonConfigs(
  incoming: Record<string, Record<string, string>> | null | undefined,
  stored: Record<string, Record<string, string>> | null | undefined,
): Record<string, Record<string, string>> {
  return restoreValue(incoming ?? {}, stored ?? {}) as Record<string, Record<string, string>>;
}

/** Whether a (new) configuration still carries the placeholder anywhere (never stored). */
export function containsCartSecretPlaceholder(value: unknown): boolean {
  if (value === CART_SECRET_PLACEHOLDER) {
    return true;
  }

  if (isPlainObject(value)) {
    return Object.values(value).some(containsCartSecretPlaceholder);
  }

  return Array.isArray(value) && value.some(containsCartSecretPlaceholder);
}
