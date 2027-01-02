/** The company that writes invoices and offers. */
export interface IssuerProfile {
  name: string;
  vatId: string;
  addressLine1: string;
  /** Not in the settings. Set when a supplier is printed as the issuer. */
  addressLine2?: string;
  postalCode: string;
  city: string;
  country: string;
  email?: string;
  /** Contact of the seller (BT-41), for example a person or department. */
  contactName?: string;
  /** Telephone number of the contact (BT-42). */
  contactPhone?: string;
  bank?: string;
  iban?: string;
  bic?: string;
}
