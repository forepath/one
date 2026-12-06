import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const NONCE_BYTES = 18;
const CSRF_CONTEXT = 'forepath-csrf-v1';

function sign(secret: string, nonce: string, binding: string): Buffer {
  return createHmac('sha256', secret).update(`${CSRF_CONTEXT}\n${nonce}\n${binding}`).digest();
}

/**
 * Issues a stateless CSRF token bound to `binding` (for example the refresh-session id). The token is
 * `<nonce>.<hmac(nonce, binding)>`, base64url encoded: it is only valid for that binding and cannot be forged without
 * the secret. Clients receive it in a response body and send it back in the CSRF header.
 */
export function issueCsrfToken(secret: string, binding: string): string {
  if (!secret || !binding) {
    throw new Error('issueCsrfToken requires a secret and a binding');
  }

  const nonce = randomBytes(NONCE_BYTES).toString('base64url');

  return `${nonce}.${sign(secret, nonce, binding).toString('base64url')}`;
}

/** Constant-time verification of a token from {@link issueCsrfToken} against the expected binding. */
export function verifyCsrfToken(secret: string, binding: string, token: unknown): boolean {
  if (!secret || !binding || typeof token !== 'string' || token.length > 256) {
    return false;
  }

  const dot = token.indexOf('.');

  if (dot <= 0 || dot === token.length - 1) {
    return false;
  }

  const nonce = token.slice(0, dot);
  const provided = Buffer.from(token.slice(dot + 1), 'base64url');
  const expected = sign(secret, nonce, binding);

  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
