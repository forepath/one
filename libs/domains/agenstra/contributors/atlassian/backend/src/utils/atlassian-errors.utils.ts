import { AtlassianAuthError } from '../types/atlassian-auth.types';

/** Category of a failed request. The error itself may contain details of the request. */
export function networkErrorKind(e: unknown): string {
  return e instanceof Error && e.name === 'AbortError' ? 'timeout' : 'network error';
}

/** OAuth error code (`invalid_client`, `access_denied`, ...) when it is a plain identifier; never free text. */
export function oauthErrorCode(json: unknown): string | null {
  const code = (json as { error?: unknown } | null)?.error;

  return typeof code === 'string' && /^[a-z_]{1,64}$/.test(code) ? code : null;
}

/**
 * Error text that is safe to persist and show: our own auth errors verbatim, timeouts / network failures as a
 * category (fetch errors can carry request details), anything else bounded.
 */
export function safeErrorMessage(e: unknown): string {
  if (e instanceof AtlassianAuthError) {
    return e.message;
  }

  if (e instanceof Error && e.name === 'AbortError') {
    return 'Atlassian request timed out';
  }

  if (e instanceof TypeError) {
    return 'Atlassian request failed (network error or invalid URL)';
  }

  const msg = e instanceof Error ? e.message : String(e);

  return msg.length > 500 ? `${msg.slice(0, 497)}...` : msg;
}
