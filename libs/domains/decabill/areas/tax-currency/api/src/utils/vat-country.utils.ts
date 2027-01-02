import { EU_MEMBER_STATE_CODES } from '../constants/eu-member-states.constants';

const EU_MEMBER_STATE_SET = new Set<string>(EU_MEMBER_STATE_CODES);

/** Normalize ISO country codes for VAT lookups (GR → EL). */
export function normalizeVatCountryCode(countryCode: string | undefined | null): string | null {
  if (!countryCode || typeof countryCode !== 'string') {
    return null;
  }

  const normalized = countryCode.trim().toUpperCase();

  if (normalized.length !== 2) {
    return null;
  }

  if (normalized === 'GR') {
    return 'EL';
  }

  return normalized;
}

export function isEuMemberState(countryCode: string | undefined | null): boolean {
  const normalized = normalizeVatCountryCode(countryCode);

  return normalized !== null && EU_MEMBER_STATE_SET.has(normalized);
}
