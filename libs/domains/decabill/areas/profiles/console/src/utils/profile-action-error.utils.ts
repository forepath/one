/** Message of an HTTP error (`{ message }` body, string or array) or a generic fallback. */
export function profileActionErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } } | null)?.error;
  const message = body?.message;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message.trim() ? message : fallback;
}
