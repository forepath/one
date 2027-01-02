/** Bounded, admin-safe message for persisted test results. */
export function sanitizeAtlassianTestMessage(message: string | undefined | null): string | null {
  if (!message) {
    return null;
  }

  const singleLine = message.replace(/[\r\n\t]+/g, ' ').trim();

  return singleLine.length > 512 ? `${singleLine.slice(0, 509)}...` : singleLine || null;
}
