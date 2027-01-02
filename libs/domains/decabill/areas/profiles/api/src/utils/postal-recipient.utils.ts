import type { PostalAddressSource, PostalRecipient } from '../types/postal-recipient.types';

import { formatCustomerDisplayName } from './profile-names.utils';

/**
 * Postal recipient from the billing profile: company and/or contact name, street lines, postal code, city, country.
 * `null` when anything a postal address needs is missing.
 */
export function buildPostalRecipient(profile: PostalAddressSource): PostalRecipient | null {
  const company = profile.company?.trim();
  const person = [profile.firstName?.trim(), profile.lastName?.trim()].filter(Boolean).join(' ');
  const nameLines = company ? [company, ...(person ? [person] : [])] : person ? [person] : [];
  const street = profile.addressLine1?.trim();
  const postalCode = profile.postalCode?.trim();
  const city = profile.city?.trim();
  const country = profile.country?.trim().toUpperCase();

  if (nameLines.length === 0 || !formatCustomerDisplayName(profile) || !street || !postalCode || !city) {
    return null;
  }

  if (!country || !/^[A-Z]{2}$/.test(country)) {
    return null;
  }

  const streetLine2 = profile.addressLine2?.trim();

  return {
    nameLines,
    streetLines: streetLine2 ? [street, streetLine2] : [street],
    postalCode,
    city,
    country,
  };
}
