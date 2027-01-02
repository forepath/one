/** Address input: a bare address or CIDR (the API validates strictly; this only guards the submit button). */
export function looksLikeAddress(value: string): boolean {
  return /^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(value.trim()) && /[.:]/.test(value);
}

/** Port input: `80`, `8000-8100` or empty. */
export function looksLikePort(value: string): boolean {
  const trimmed = value.trim();

  if (!trimmed) return true;

  const match = /^(\d{1,5})(?:\s*[-:]\s*(\d{1,5}))?$/.exec(trimmed);

  if (!match) return false;

  const from = Number(match[1]);
  const to = Number(match[2] ?? match[1]);

  return from >= 1 && to <= 65535 && from <= to;
}

/** Bond names accepted by the API (`bond1`). */
export function looksLikeBondName(value: string): boolean {
  return /^[a-z][a-z0-9_-]{0,14}$/.test(value.trim());
}

/** VLAN names accepted by the API. */
export function looksLikeVlanName(value: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/.test(value.trim());
}

/** Optional integer field (`''` = not set); null when invalid. */
export function parseOptionalInt(
  value: string | number | null | undefined,
  min: number,
  max: number,
): number | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return undefined;

  const text = String(value).trim();

  if (!/^\d{1,6}$/.test(text)) return null;

  const number = Number(text);

  return number >= min && number <= max ? number : null;
}
