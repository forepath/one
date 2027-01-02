/** Extract a readable message from OpenCode SDK / HTTP error payloads. */
export function formatOpenCodeError(error: unknown): string {
  if (error == null) {
    return 'unknown error';
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;

    if (typeof record['message'] === 'string' && record['message'].trim()) {
      return record['message'];
    }

    const data = record['data'];

    if (data && typeof data === 'object') {
      const nested = data as Record<string, unknown>;

      if (typeof nested['message'] === 'string' && nested['message'].trim()) {
        return nested['message'];
      }
    }

    try {
      return JSON.stringify(error);
    } catch {
      return 'unknown error';
    }
  }

  return String(error);
}
