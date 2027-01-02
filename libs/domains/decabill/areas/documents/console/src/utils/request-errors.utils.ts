/** Error text of a failed request (server message when there is one). */
export function adminDocumentErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const body = (error as { error?: unknown }).error;

    if (body && typeof body === 'object' && 'message' in body) {
      const message = (body as { message?: unknown }).message;

      return Array.isArray(message) ? message.join(', ') : String(message);
    }
  }

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}

/** Message of an API error (class-validator lists are joined). */
export function documentSigningErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const nested = (error as { error?: { message?: unknown } }).error;

    if (typeof nested?.message === 'string' && nested.message) {
      return nested.message;
    }

    if (Array.isArray(nested?.message) && nested.message.length > 0) {
      return nested.message.join(' ');
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return 'An unexpected error occurred';
}

/** Message of a failed request (server message when there is one). */
export function documentRequestErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } } | null)?.error;
  const message = body && typeof body === 'object' ? body.message : null;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message ? message : fallback;
}
