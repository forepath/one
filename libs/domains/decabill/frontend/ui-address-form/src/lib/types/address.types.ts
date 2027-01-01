/** Address as the form edits it. Empty fields are empty texts. */
export interface AddressValue {
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  state: string;
  /** Two letters (ISO 3166-1). */
  country: string;
}

export interface AddressCountry {
  code: string;
  name: string;
}
