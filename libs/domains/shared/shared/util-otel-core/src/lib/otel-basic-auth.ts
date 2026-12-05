import { createHash, timingSafeEqual } from 'node:crypto';

import type { OtelAuthCredentials } from './otel-runtime.config';

/** `WWW-Authenticate` challenge sent with 401 responses from the metrics endpoint. */
export const OTEL_BASIC_AUTH_CHALLENGE = 'Basic realm="OpenTelemetry"';

/** Constant-time string comparison (hashes both sides so lengths never leak). */
export function safeEqualOtelSecret(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = createHash('sha256').update(right, 'utf8').digest();

  return timingSafeEqual(leftDigest, rightDigest);
}

export function parseOtelBasicAuthHeader(header: string | undefined): OtelAuthCredentials | null {
  if (!header?.startsWith('Basic ')) {
    return null;
  }

  const encoded = header.slice('Basic '.length).trim();
  let decoded: string;

  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return null;
  }

  const separatorIndex = decoded.indexOf(':');

  if (separatorIndex < 0) {
    return null;
  }

  return {
    username: decoded.slice(0, separatorIndex),
    password: decoded.slice(separatorIndex + 1),
  };
}

/**
 * Returns true when the `Authorization` header carries the expected Basic credentials.
 * Empty expected credentials never authorize.
 */
export function isOtelBasicAuthAuthorized(
  authorizationHeader: string | undefined,
  credentials: OtelAuthCredentials,
): boolean {
  if (!credentials.username || !credentials.password) {
    return false;
  }

  const provided = parseOtelBasicAuthHeader(authorizationHeader);

  if (!provided) {
    return false;
  }

  // Evaluate both comparisons so timing does not reveal which part mismatched.
  const usernameMatches = safeEqualOtelSecret(provided.username, credentials.username);
  const passwordMatches = safeEqualOtelSecret(provided.password, credentials.password);

  return usernameMatches && passwordMatches;
}
