/** Saves a downloaded file (notice PDF, case file) under the given name. */
export function saveDunningBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Readable message of a failed request (Nest error body, validation message list, or the HTTP error text). */
export function dunningErrorMessage(error: unknown, fallback = 'Request failed'): string {
  const failure = error as { error?: { message?: string | string[] }; message?: string } | null;
  const message = failure?.error?.message;

  if (Array.isArray(message)) return message.join(', ');

  return message || failure?.message || fallback;
}

/** Today as `YYYY-MM-DD` (local date; date inputs and the pause / mark-sent payloads use this format). */
export function todayIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${now.getFullYear()}-${month}-${day}`;
}
