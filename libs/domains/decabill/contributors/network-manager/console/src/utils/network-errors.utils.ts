/** HTTP errors carry the API message in `error.message`; everything else falls back to a generic text. */
export function normalizeNetworkManagerError(error: unknown): string {
  const apiMessage = (error as { error?: { message?: unknown } })?.error?.message;

  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;

  if (Array.isArray(apiMessage) && typeof apiMessage[0] === 'string') return apiMessage[0];

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return 'An unexpected error occurred';
}
