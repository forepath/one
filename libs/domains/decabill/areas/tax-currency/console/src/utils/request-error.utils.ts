/** What the server has answered, or the other text if it has not said anything. */
export function getRequestErrorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } | string | null } | null)?.error;
  const message = body && typeof body === 'object' ? body.message : null;

  if (Array.isArray(message)) return message.join(', ');

  return typeof message === 'string' && message ? message : fallback;
}
