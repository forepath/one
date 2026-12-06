/**
 * Incoming correlation ids end up in logs, response headers, outbound requests and traces. Only a conservative
 * character set is accepted (letters, digits and `. _ : -`, 1 to 128 characters); anything else is dropped so the
 * caller generates a fresh UUID instead of echoing attacker-controlled text (log forging, header injection).
 */
export const CORRELATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/** Returns the trimmed id when it matches {@link CORRELATION_ID_PATTERN}, otherwise `undefined`. */
export function normalizeIncomingCorrelationId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const trimmed = raw.trim();

  return CORRELATION_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}
