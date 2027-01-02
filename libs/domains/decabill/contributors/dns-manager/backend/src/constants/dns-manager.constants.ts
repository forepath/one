import type { AddonNavigationEntryDefinition, DnsGrantAccess } from '@forepath/decabill/backend/util-contributor-host';

/** Module key of the DNS Manager add-on (catalog add-ons with `implementationType: module` reference it). */
export const DNS_MANAGER_MODULE_KEY = 'dns-manager';
export const DNS_MANAGER_TAB_ID = 'dns-manager';

/** Addon config fields of the DNS Manager module (admin defaults on the catalog add-on). */
export const DNS_MANAGER_CONFIG_DEFAULT_ACCESS = 'DNS_DEFAULT_ACCESS';
export const DNS_MANAGER_CONFIG_RECORD_QUOTA = 'DNS_RECORD_QUOTA';
export const DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT = 'DNS_SUBDOMAIN_LIMIT';
export const DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES = 'DNS_ALLOW_CUSTOMER_ZONES';

export const DEFAULT_DNS_GRANT_ACCESS: DnsGrantAccess = 'write';
export const DEFAULT_DNS_RECORD_QUOTA = 50;
export const MAX_DNS_RECORD_QUOTA = 1000;
export const DEFAULT_DNS_SUBDOMAIN_LIMIT = 3;
export const MAX_DNS_SUBDOMAIN_LIMIT = 50;
/** Domains connected through own DNS accounts of one customer (no costs for the operator, abuse protection only). */
export const MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER = 50;

/** Attempts to remove a record of an ended service before it is left in place and the customer is told. */
export const DNS_RECORD_CLEANUP_MAX_ATTEMPTS = 3;

/** Customer zones per service (self-service). */
export const MAX_DNS_CUSTOMER_ZONES_PER_SERVICE = 5;

/** Navigation entry (customer page "Domains", `/addons/domains`). */
export const DNS_MANAGER_NAVIGATION_ENTRY_ID = 'domains';
export const DNS_MANAGER_NAVIGATION_ICON = 'globe2';
/** Both pages have no own rule: shown like those of all other add-ons. */
export const DNS_MANAGER_PAGES: readonly AddonNavigationEntryDefinition[] = [
  {
    id: DNS_MANAGER_NAVIGATION_ENTRY_ID,
    area: 'customer',
    label: 'DNS',
    icon: DNS_MANAGER_NAVIGATION_ICON,
    order: 99,
  },
  {
    id: DNS_MANAGER_NAVIGATION_ENTRY_ID,
    area: 'admin',
    label: 'DNS zones',
    icon: DNS_MANAGER_NAVIGATION_ICON,
    order: 99,
  },
];

/** Compares customer domains with the provider and removes unused ones that were never delegated. */
export const DNS_MANAGER_CHECK_JOB = 'domain-checks';
export const DNS_MANAGER_CHECK_INTERVAL_MS = 10 * 60_000;
/** Domains waiting for their delegation are checked every run, active ones once a day. */
export const DNS_ACTIVE_DOMAIN_CHECK_MS = 24 * 60 * 60_000;
export const DNS_DOMAIN_CHECK_BATCH = 50;
/** Time between the announcement and the removal of an unused domain. */
export const DNS_DOMAIN_EXPIRY_NOTICE_DAYS = 7;

/** Error codes the console localizes. */
export const DNS_DOMAIN_ERROR_CODES = {
  /** The new domain is inside (or contains) a domain the caller has already: `parent: { id, name }`. */
  coveredByOwnDomain: 'DNS_DOMAIN_COVERED_BY_OWN',
  /** The new domain is inside a platform zone one of the caller's services can use: `offer: { … }`. */
  coveredByOffer: 'DNS_DOMAIN_COVERED_BY_OFFER',
  alreadyManaged: 'DNS_DOMAIN_ALREADY_MANAGED',
  notAllowed: 'DNS_DOMAINS_NOT_ALLOWED',
  limitReached: 'DNS_DOMAIN_LIMIT_REACHED',
  assigned: 'DNS_DOMAIN_ASSIGNED',
  usedByAddon: 'DNS_DOMAIN_USED_BY_ADDON',
  readOnly: 'DNS_DOMAIN_READ_ONLY',
} as const;

/** Codes of a domain that is kept in the wrong place for the plan. The console translates them, the host has the same. */
export const DNS_ACCOUNT_ERROR_CODES = {
  prohibited: 'DNS_ACCOUNT_PROHIBITED',
  required: 'DNS_ACCOUNT_REQUIRED',
} as const;

/** API error code of a refused change to a record another add-on manages. */
export const DNS_RECORD_OWNED_BY_MODULE_CODE = 'DNS_RECORD_OWNED_BY_MODULE';

/** How long a generated label stays reserved for the service that generated it (until "Add subdomain"). */
export const DNS_LABEL_HOLD_MS = 15 * 60_000;

/** Grants customers may remove themselves (`admin`: assigned by the operator). */
export const DNS_CUSTOMER_GRANT_ORIGINS: readonly string[] = ['custom', 'generated', 'customer'];

/** Record and grant changes per client and minute (provider rate limits, abuse). */
export const DNS_MANAGER_WRITE_THROTTLE = { default: { limit: 30, ttl: 60_000 } };
