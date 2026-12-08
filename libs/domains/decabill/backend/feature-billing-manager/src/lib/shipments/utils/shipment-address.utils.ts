import type { DeliveryAddressSnapshot } from '../../shop/constants/shop.constants';

/** Fields that identify a destination (recipient and address; the phone number does not change where a parcel goes). */
const DESTINATION_FIELDS: ReadonlyArray<keyof DeliveryAddressSnapshot> = [
  'recipientName',
  'company',
  'addressLine1',
  'addressLine2',
  'postalCode',
  'city',
  'state',
  'country',
];
const normalize = (value: unknown): string =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE') : '';

/** Same recipient and destination: every identifying field equal, ignoring case and surrounding / repeated spaces. */
export function sameDestination(
  a: DeliveryAddressSnapshot | null | undefined,
  b: DeliveryAddressSnapshot | null | undefined,
): boolean {
  if (!a || !b) {
    return false;
  }

  return DESTINATION_FIELDS.every((field) => normalize(a[field]) === normalize(b[field]));
}
