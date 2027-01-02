export const CUSTOMER_TASK_TYPES = {
  invoiceOverdue: 'invoice.overdue',
  invoiceDue: 'invoice.due',
  offerPending: 'offer.pending',
  documentSign: 'document.sign',
  domainOwnerUnverified: 'domain.owner_unverified',
  domainNameserversRequired: 'domain.nameservers_required',
  cloudAccountInvalid: 'cloud_account.invalid',
  dnsAccountInvalid: 'dns_account.invalid',
} as const;

export const CUSTOMER_TASKS_PER_TYPE = 20;
export const CUSTOMER_TASKS_MAX = 100;
/** Unpaid invoices show up this many days before they are due. */
export const INVOICE_DUE_SOON_DAYS = 7;
/** Offers and documents that expire within this many days are marked as urgent. */
export const EXPIRES_SOON_DAYS = 3;
/** A check lasts until the end of the customer's day: the console sends it, longer ones are refused. */
export const MAX_CHECK_MS = 36 * 3_600_000;
export const DEFAULT_CHECK_MS = 24 * 3_600_000;
/** Time an add-on has to report its tasks before the list goes out without them. */
export const ADDON_TASKS_TIMEOUT_MS = 2_000;

export const CUSTOMER_TASK_TYPE_PATTERN = /^[a-z][a-z0-9_.-]{2,127}$/;
