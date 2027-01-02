import type { DomainAction, DomainDsForm, DomainStatus } from '../types/domain-manager.types';

/** Key of the contributor and of its state. */
export const DOMAIN_MANAGER_KEY = 'domain-manager';
export const DOMAIN_TAB_ID = 'domain';
/** Kind of service that plans for domains deliver. */
export const DOMAIN_SERVICE_KIND = 'domain';
/** `domains` is the address of the DNS page. */
export const DOMAINS_PAGE_ID = 'registered-domains';
export const DOMAIN_CONTACTS_PAGE_ID = 'domain-contacts';
export const DOMAIN_CONTACTS_PAGE = ['/addons', DOMAIN_CONTACTS_PAGE_ID];

/** Route data flag of the pages under Administration → Extensions. */
export const DOMAINS_ADMIN_ROUTE_DATA_KEY = 'registeredDomainsAdmin';

/** Orders take from seconds to days: an open page reads the domain again this often. */
export const DOMAIN_POLL_MS = 20_000;

export const MAX_DOMAIN_NAMESERVERS = 8;
export const MIN_DOMAIN_NAMESERVERS = 2;
/** Endings that are looked up for a name without one. */
export const DOMAIN_CHECK_LIMIT = 10;
/** Most entries that a list of the server answers with. */
export const DOMAIN_LIST_LIMIT = 200;

export const DOMAIN_ACTIONS: readonly DomainAction[] = ['register', 'transfer', 'connect'];
export const DOMAIN_STATUSES: readonly DomainStatus[] = [
  'active',
  'ordered',
  'pending',
  'failed',
  'expired',
  'redemption',
  'transferring_out',
  'ended',
];

/** ECDSA P-256 with SHA-256, what most DNS providers use. */
export const EMPTY_DS_FORM: DomainDsForm = { keyTag: '', algorithm: '13', digestType: '2', digest: '', publicKey: '' };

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
