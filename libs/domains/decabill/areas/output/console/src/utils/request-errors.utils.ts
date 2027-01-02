/** What the server says about a failed request. */
export function readRequestError(error: unknown): string {
  const { error: body, message } = (error ?? {}) as { error?: { message?: unknown } | null; message?: unknown };
  const reason = body?.message ?? message;

  if (Array.isArray(reason)) return reason.join(', ');

  return typeof reason === 'string' && reason ? reason : 'Failed to load spool jobs';
}
