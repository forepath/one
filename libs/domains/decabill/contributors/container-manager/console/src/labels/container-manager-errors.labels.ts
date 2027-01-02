import { knownContainersError } from './container-swarms.labels';

/** HTTP errors carry the API message in `error.message`; everything else falls back to a generic text. */
export function normalizeContainerManagerError(error: unknown): string {
  const known = knownContainersError(error);

  if (known) return known;

  const apiMessage = (error as { error?: { message?: unknown } })?.error?.message;

  if (typeof apiMessage === 'string' && apiMessage.trim()) return apiMessage;

  if (Array.isArray(apiMessage) && typeof apiMessage[0] === 'string') return apiMessage[0];

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  if (error && typeof error === 'object' && 'message' in error) return String(error.message);

  return 'An unexpected error occurred';
}
