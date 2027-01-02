import { PostalProviderError } from '@forepath/decabill/backend/util-contributor-host';
import { PingenError } from 'pingen2-sdk-js';

/** Short network error cause (error code and message of the fetch failure), never request data. */
function describeNetworkCause(cause: unknown): string | null {
  const parts: string[] = [];
  let current: unknown = cause;

  for (let depth = 0; depth < 3 && current instanceof Error; depth += 1) {
    const code = (current as Error & { code?: unknown }).code;

    parts.push(typeof code === 'string' ? `${code}: ${current.message}` : current.message);
    current = (current as Error & { cause?: unknown }).cause;
  }

  return parts.length > 0 ? parts.join(' / ').slice(0, 300) : null;
}

/**
 * Error text for admins and logs: HTTP status and Pingen's error titles / details (JSON:API `errors`), never request
 * data or credentials.
 */
export function describePingenError(error: unknown): string {
  if (error instanceof PingenError) {
    const body = error.body as { errors?: Array<{ title?: unknown; detail?: unknown }> } | undefined;
    const details = (Array.isArray(body?.errors) ? body.errors : [])
      .map((entry) => [entry.title, entry.detail].filter((part) => typeof part === 'string' && part).join(': '))
      .filter(Boolean)
      .slice(0, 3)
      .join('; ');

    if (error.status === 401 || error.status === 403) {
      return `Pingen rejected the credentials (status ${error.status}); check PINGEN_CLIENT_ID, PINGEN_CLIENT_SECRET, PINGEN_ORGANISATION_ID and PINGEN_ENVIRONMENT (staging and production use separate accounts)`;
    }

    if (error.status === 0) {
      // Network level (DNS, TLS, connection reset, timeout): the SDK keeps the original error as body.
      return `Pingen could not be reached: ${describeNetworkCause(error.body) ?? error.message}`;
    }

    return `Pingen request failed (status ${error.status})${details ? `: ${details.slice(0, 300)}` : ''}`;
  }

  return error instanceof Error ? error.message.slice(0, 300) : 'Pingen request failed';
}

/** Network failures, timeouts, rate limits and server errors are worth retrying; 4xx answers are not. */
export function isRetryablePingenError(error: unknown): boolean {
  if (error instanceof PingenError) {
    // 409: a request with the same idempotency key is still running; the retry gets its result.
    return (
      error.status === 0 || error.status === 408 || error.status === 409 || error.status === 429 || error.status >= 500
    );
  }

  // Upload / fetch failures (network, timeout) and unexpected responses.
  return !(error instanceof PostalProviderError) || error.retryable;
}
