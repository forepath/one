import { POSTAL_CODE_FORMATS } from '../constants/postal-codes.constants';
import type { AddressValue } from '../types/address.types';

const REQUIRED_FIELDS = ['addressLine1', 'postalCode', 'city', 'country'] as const satisfies (keyof AddressValue)[];

/** The address has everything a letter or parcel needs. */
export function isAddressComplete(address: AddressValue): boolean {
  return REQUIRED_FIELDS.every((field) => address[field].trim() !== '');
}

/**
 * An example if the postal code does not look like one of the country, else `null`. Only for a hint: unusual codes
 * exist, so the address can still be saved.
 */
export function expectedPostalCode(address: Pick<AddressValue, 'country' | 'postalCode'>): string | null {
  const postalCode = address.postalCode.trim();
  const format = POSTAL_CODE_FORMATS[address.country.trim().toUpperCase()];

  return postalCode && format && !format.pattern.test(postalCode) ? format.example : null;
}

/** Leaves out an empty country: the API accepts none, but not an empty one. */
export function withOptionalCountry<T extends { country?: string | null }>(address: T): T {
  if (address.country?.trim()) return address;

  const { country: _country, ...rest } = address;

  return rest as T;
}
