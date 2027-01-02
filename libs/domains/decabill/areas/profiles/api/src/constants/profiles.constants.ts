/** Key of the area, also the name of its live updates. */
export const PROFILES_AREA = 'profiles';

/** How customers get their documents. With `letter` they are posted in addition to the email. */
export const CustomerDeliveryPreference = { EMAIL: 'email', LETTER: 'letter' } as const;

export type CustomerDeliveryPreference = (typeof CustomerDeliveryPreference)[keyof typeof CustomerDeliveryPreference];

export const CUSTOMER_DELIVERY_PREFERENCES: readonly CustomerDeliveryPreference[] =
  Object.values(CustomerDeliveryPreference);

/** Formats of electronic invoices that a customer can ask for. */
export const CUSTOMER_EINVOICE_FORMATS = [
  'factur-x-en16931',
  'factur-x-basic',
  'factur-x-extended',
  'xrechnung-cii',
  'xrechnung-ubl',
  'peppol-bis-3',
  'ubl-en16931',
] as const;

/** Business that keeps the currency of a customer fixed while it is open. In the order in which it is named. */
export const CUSTOMER_CURRENCY_BLOCKERS = [
  /** A subscription that has not ended. */
  'subscriptions',
  /** A position that is not billed yet. */
  'open_positions',
  /** An issued invoice that is not settled, also with credit for the customer. */
  'invoices',
  /** A sent offer without an answer, or an accepted one that is not fulfilled yet. */
  'offers',
  /** A redeemed promotion with an amount left. */
  'promotions',
] as const;
