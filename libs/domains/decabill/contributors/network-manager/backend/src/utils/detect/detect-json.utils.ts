export function parseJsonArray(raw: string | undefined): Record<string, unknown>[] {
  const text = (raw ?? '').trim();

  if (!text) return [];

  try {
    const parsed: unknown = JSON.parse(text);

    return Array.isArray(parsed)
      ? parsed.map((row) => asRecord(row)).filter((row): row is Record<string, unknown> => !!row)
      : [];
  } catch {
    return [];
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
