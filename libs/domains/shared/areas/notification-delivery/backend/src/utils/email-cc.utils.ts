/**
 * Carbon-copy list of an email: trimmed, without blanks, without the primary recipient and without duplicates
 * (compared case-insensitively; the first spelling is kept).
 */
export function normalizeEmailCc(to: string, cc?: readonly string[] | null): string[] {
  const seen = new Set<string>([to.trim().toLowerCase()]);
  const result: string[] = [];

  for (const raw of cc ?? []) {
    const address = typeof raw === 'string' ? raw.trim() : '';
    const key = address.toLowerCase();

    if (!address || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(address);
  }

  return result;
}
