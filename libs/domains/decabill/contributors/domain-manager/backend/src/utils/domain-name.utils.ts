import { domainToUnicode } from 'node:url';

import { normalizeZoneName } from '@forepath/decabill/backend/util-contributor-host';

export { normalizeZoneName as normalizeDomainName };

/** The name as people write it (`müller.de`), for display only. */
export function displayDomainName(name: string): string {
  return domainToUnicode(name) || name;
}

/** Possible TLDs of a name, longest first: `a.co.uk` → `co.uk`, `uk`. */
export function tldCandidates(name: string): string[] {
  const labels = name.split('.');

  return labels.slice(1).map((_, index) => labels.slice(index + 1).join('.'));
}

/** Whether `name` is exactly one label below `tld`, which is what can be registered. */
export function isRegistrableName(name: string, tld: string): boolean {
  return name.endsWith(`.${tld}`) && !name.slice(0, -(tld.length + 1)).includes('.');
}

export function normalizeTld(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, '');
}

/** TLDs a plan offers; empty: all. Stored as a list or as text separated by commas or spaces. */
export function planTlds(providerConfigDefaults: Record<string, unknown> | null | undefined): string[] {
  const raw = providerConfigDefaults?.['domainTlds'];
  const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,;]+/) : [];

  return [...new Set(values.filter((value): value is string => typeof value === 'string').map(normalizeTld))].filter(
    Boolean,
  );
}

/** Nameservers as sent to a registrar: lower case host names without duplicates; null when one is not valid. */
export function normalizeNameservers(raw: unknown): string[] | null {
  const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[\s,;]+/) : [];
  const names: string[] = [];

  for (const value of values) {
    if (typeof value !== 'string') return null;

    if (!value.trim()) continue;

    const name = normalizeZoneName(value);

    if (!name) return null;

    if (!names.includes(name)) names.push(name);
  }

  return names;
}

export function sameNameservers(left: readonly string[], right: readonly string[]): boolean {
  const normalize = (names: readonly string[]): string =>
    names
      .map((name) => name.toLowerCase().replace(/\.$/, ''))
      .sort()
      .join(',');

  return left.length > 0 && normalize(left) === normalize(right);
}
