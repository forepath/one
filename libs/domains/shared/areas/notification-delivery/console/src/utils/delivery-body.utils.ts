/** Body of a delivery for reading. JSON is indented, nothing becomes a dash. */
export function formatDeliveryBody(body: Record<string, unknown> | string | null | undefined): string {
  const value = typeof body === 'string' ? body.trim() : body;

  if (!value || (typeof value === 'object' && Object.keys(value).length === 0)) return '-';

  try {
    return JSON.stringify(typeof value === 'string' ? JSON.parse(value) : value, null, 2);
  } catch {
    return String(body);
  }
}
