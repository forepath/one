/** Module key of the Domain add-on and the ids its backend module registers. */
export const DOMAIN_MODULE_KEY = 'domain-manager';
export const DOMAIN_TAB_ID = 'domain';
/** `domains` is the address of the DNS page. */
export const DOMAINS_PAGE_ID = 'registered-domains';
export const DOMAIN_CONTACTS_PAGE_ID = 'domain-contacts';

/** Route data flag of the pages under Administration → Extensions. */
export const DOMAINS_ADMIN_ROUTE_DATA_KEY = 'registeredDomainsAdmin';

export const MAX_DOMAIN_NAMESERVERS = 8;
export const MIN_DOMAIN_NAMESERVERS = 2;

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
} as const;
