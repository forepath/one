/**
 * Origins the browser app talks to according to the runtime CONFIG (REST APIs, WebSocket endpoints, OIDC issuer, …).
 * Populated whenever the server resolves CONFIG (warm-up, HTML inject, `GET /config`) and read by the CSP
 * middleware for `connect-src`.
 */

const CSP_SOURCE_SCHEMES = new Set(['http:', 'https:', 'ws:', 'wss:']);
/** Scheme, host (letters, digits, dots, dashes, IPv6 brackets) and port only: nothing that can break a CSP. */
const SAFE_CSP_ORIGIN = /^(https?|wss?):\/\/[A-Za-z0-9._\-[\]:]+$/;
const URL_LIKE_VALUE = /^(https?|wss?):\/\//i;
const MAX_CONFIG_DEPTH = 32;
let runtimeConfigOrigins: readonly string[] = [];

/** Normalizes one URL to a CSP-safe origin, or null for other schemes / invalid values. */
export function toCspSafeOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());

    if (!CSP_SOURCE_SCHEMES.has(url.protocol)) {
      return null;
    }

    const origin = url.origin;

    return SAFE_CSP_ORIGIN.test(origin) ? origin : null;
  } catch {
    return null;
  }
}

/**
 * Adds the WebSocket counterpart of every http(s) origin (and vice versa), so Socket.IO / WebSocket upgrades of an
 * API origin are allowed regardless of how browsers map schemes in host sources.
 */
export function withWebSocketCounterparts(origins: readonly string[]): string[] {
  const result: string[] = [];
  const add = (origin: string) => {
    if (!result.includes(origin)) {
      result.push(origin);
    }
  };

  for (const origin of origins) {
    add(origin);

    if (origin.startsWith('https://')) {
      add(`wss://${origin.slice('https://'.length)}`);
    } else if (origin.startsWith('http://')) {
      add(`ws://${origin.slice('http://'.length)}`);
    } else if (origin.startsWith('wss://')) {
      add(`https://${origin.slice('wss://'.length)}`);
    } else if (origin.startsWith('ws://')) {
      add(`http://${origin.slice('ws://'.length)}`);
    }
  }

  return result;
}

/** Collects the origins of every URL-valued string in a runtime CONFIG object (nested objects and arrays). */
export function collectCspOriginsFromConfig(value: unknown): string[] {
  const origins: string[] = [];
  const visit = (node: unknown, depth: number): void => {
    if (depth > MAX_CONFIG_DEPTH || node === null || node === undefined) {
      return;
    }

    if (typeof node === 'string') {
      if (!URL_LIKE_VALUE.test(node.trim())) {
        return;
      }

      const origin = toCspSafeOrigin(node);

      if (origin && !origins.includes(origin)) {
        origins.push(origin);
      }

      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, depth + 1);
      }

      return;
    }

    if (typeof node === 'object') {
      for (const item of Object.values(node as Record<string, unknown>)) {
        visit(item, depth + 1);
      }
    }
  };

  visit(value, 0);

  return origins;
}

/** Replaces the CONFIG-derived origins (an empty or missing CONFIG clears them). */
export function setRuntimeConfigCspOrigins(config: unknown): void {
  runtimeConfigOrigins = withWebSocketCounterparts(collectCspOriginsFromConfig(config));
}

export function getRuntimeConfigCspOrigins(): readonly string[] {
  return runtimeConfigOrigins;
}

export function clearRuntimeConfigCspOrigins(): void {
  runtimeConfigOrigins = [];
}
