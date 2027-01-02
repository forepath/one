import { MAX_DOMAIN_NAMESERVERS, MIN_DOMAIN_NAMESERVERS } from '../constants/domain-manager.constants';

/** Nameservers typed one per line (or separated by commas). */
export function parseNameservers(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .map((value) => value.trim().toLowerCase().replace(/\.$/, ''))
        .filter(Boolean),
    ),
  ];
}

export function isNameserver(value: string): boolean {
  return value.length <= 253 && /^(?=.*\.)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(value);
}

/** Registries need at least two and take up to eight. */
export function areNameserversValid(names: readonly string[]): boolean {
  return names.length >= MIN_DOMAIN_NAMESERVERS && names.length <= MAX_DOMAIN_NAMESERVERS && names.every(isNameserver);
}
