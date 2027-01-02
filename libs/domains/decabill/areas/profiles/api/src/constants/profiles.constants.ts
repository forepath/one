/** Key of the area. */
export const PROFILES_AREA = 'profiles';

/** Detail pages that other areas add tabs to. */
export const CUSTOMER_PROFILE_PAGE_ID = 'customer-profile';
export const SUPPLIER_PROFILE_PAGE_ID = 'supplier-profile';
export const EMPLOYEE_PROFILE_PAGE_ID = 'employee-profile';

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

/** What the console can watch. Everything has its own rule for who may read it. */
export const PROFILES_LIVE_AREAS = {
  customers: 'customers',
  suppliers: 'suppliers',
  employees: 'employees',
  references: 'customer-references',
} as const;
