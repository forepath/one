export const DOMAIN_MODULE_KEY = 'domain-manager';
export const DOMAIN_DISPLAY_NAME = 'Domain';
export const DOMAIN_DNS_MODULE_KEY = 'dns-manager';

export const DOMAIN_TAB_ID = 'domain';
/** `domains` is the address of the DNS page. */
export const DOMAIN_NAVIGATION_ENTRY_ID = 'registered-domains';
export const DOMAIN_NAVIGATION_ICON = 'link-45deg';
export const DOMAIN_CONTACTS_ENTRY_ID = 'domain-contacts';
export const DOMAIN_CONTACTS_ICON = 'person-vcard';

export const DOMAIN_RECONCILE_JOB = 'domain-reconcile';
export const DOMAIN_TLD_JOB = 'domain-tlds';
export const DOMAIN_RECONCILE_INTERVAL_MS = 60_000;
/** Short, so a new plan has its endings and prices within minutes. */
export const DOMAIN_TLD_CHECK_INTERVAL_MS = 2 * 60_000;
export const DOMAIN_ACCOUNT_CHECK_JOB = 'domain-registrar-accounts';
export const DOMAIN_ACCOUNT_CHECK_INTERVAL_MS = 60 * 60_000;
/** Prices older than this are read again. */
export const DOMAIN_TLD_MAX_AGE_MS = 24 * 60 * 60_000;
/** Endings a plan names but the price list lacks are asked for again after this time. */
export const DOMAIN_TLD_MISSING_RETRY_MS = 15 * 60_000;

/** Keys of a domain order in the requested configuration. */
export const DOMAIN_CONFIG = {
  domain: 'domain',
  action: 'domainAction',
  ownerContactId: 'domainOwnerContactId',
  adminContactId: 'domainAdminContactId',
  techContactId: 'domainTechContactId',
  billingContactId: 'domainBillingContactId',
  nameservers: 'domainNameservers',
  authCode: 'domainAuthCode',
  privacy: 'domainPrivacy',
  dnsAccountId: 'domainDnsAccountId',
  /** Plan setting: TLDs customers can order; empty: every TLD of the registrars. */
  tlds: 'domainTlds',
} as const;

export const DOMAIN_ACTIONS = ['register', 'transfer', 'connect'] as const;
export type DomainAction = (typeof DOMAIN_ACTIONS)[number];

/**
 * `ordered`: nothing was sent to the registrar yet. `pending`: sent, waiting for the registry. `failed`: refused, can be
 * tried again. `ended`: the contract is over (the domain may still run until it expires).
 */
export const DOMAIN_STATUSES = [
  'ordered',
  'pending',
  'active',
  'failed',
  'expired',
  'redemption',
  'transferring_out',
  'ended',
] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

/** `zone`: our DNS zone and its nameservers; `external`: nameservers named by the customer. */
export type DomainNameserverMode = 'zone' | 'external';
/** Steps after the domain is ours. `kept`: the zone exists, the domain still uses its old nameservers. */
export type DomainZoneState = 'none' | 'pending' | 'kept' | 'ready' | 'blocked';

export const DOMAIN_OPERATION_KINDS = ['register', 'transfer', 'renew', 'owner_change'] as const;
export type DomainOperationKind = (typeof DOMAIN_OPERATION_KINDS)[number];
/** `unclear`: the registrar may have executed it; it is looked up and never sent again blindly. */
export type DomainOperationStatus = 'sending' | 'waiting' | 'succeeded' | 'failed' | 'unclear';

export const DOMAIN_ERROR_CODES = {
  invalidName: 'DOMAIN_INVALID_NAME',
  tldNotOffered: 'DOMAIN_TLD_NOT_OFFERED',
  notAvailable: 'DOMAIN_NOT_AVAILABLE',
  premium: 'DOMAIN_PREMIUM',
  alreadyManaged: 'DOMAIN_ALREADY_MANAGED',
  contactRequired: 'DOMAIN_CONTACT_REQUIRED',
  contactIncomplete: 'DOMAIN_CONTACT_INCOMPLETE',
  contactInUse: 'DOMAIN_CONTACT_IN_USE',
  authCodeRequired: 'DOMAIN_AUTH_CODE_REQUIRED',
  accountRequired: 'DOMAIN_ACCOUNT_REQUIRED',
  notInAccount: 'DOMAIN_NOT_IN_ACCOUNT',
  notSupported: 'DOMAIN_NOT_SUPPORTED',
  registrar: 'DOMAIN_REGISTRAR_ERROR',
  busy: 'DOMAIN_BUSY',
  inactive: 'DOMAIN_INACTIVE',
  priceUnavailable: 'DOMAIN_PRICE_UNAVAILABLE',
} as const;

export const MAX_DOMAIN_CONTACTS_PER_CUSTOMER = 100;
export const MAX_DOMAIN_CHECKS = 10;
export const MAX_DOMAIN_NAMESERVERS = 8;
export const DOMAIN_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
export const DOMAIN_CHECK_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
