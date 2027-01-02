export function decodeField(field: string | undefined): string {
  return field?.startsWith(':') ? Buffer.from(field.slice(1), 'base64').toString('utf-8') : '';
}

export function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);

    return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function toCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
    : null;
}

/** Counts of bytes and files are stored as text: they can be larger than an integer column. */
export function toStoredCount(value: number | null): string | null {
  return value === null ? null : String(value);
}

/** The other way around. */
export function readStoredCount(value: string | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}
