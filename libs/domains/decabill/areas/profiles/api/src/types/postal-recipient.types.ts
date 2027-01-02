import type { CustomerRecord } from './profile-records.types';

export type PostalAddressSource = Partial<
  Pick<
    CustomerRecord,
    'company' | 'firstName' | 'lastName' | 'addressLine1' | 'addressLine2' | 'postalCode' | 'city' | 'country'
  >
>;

/** Lines of an address on a letter. */
export interface PostalRecipient {
  /** Company, then the person. */
  nameLines: string[];
  streetLines: string[];
  postalCode: string;
  city: string;
  /** Two letters in upper case. */
  country: string;
}
