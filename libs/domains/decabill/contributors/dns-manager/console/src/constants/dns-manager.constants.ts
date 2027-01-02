import type { DnsChangeArea, DnsChangeKind, DnsValueName, DnsView } from '../types/dns-requests.types';

/** Key of the contributor, of its state and of its tab on the page of a service. */
export const DNS_MANAGER_KEY = 'dns-manager';
export const DNS_MANAGER_TAB_ID = 'dns-manager';
export const DNS_DOMAINS_PAGE_ID = 'domains';
export const DNS_DOMAINS_PAGE = ['/addons', DNS_DOMAINS_PAGE_ID];
/** The list of all zones in the administration belongs to the host. */
export const DNS_ZONES_PAGE = ['/administration', 'dns-zones'];

/** Route data flag of the admin variant of the domain page (Administration → Providers → DNS → zone). */
export const DNS_DOMAINS_ADMIN_ROUTE_DATA_KEY = 'dnsDomainsAdmin';

export const DNS_RECORD_TTLS = [1, 60, 300, 600, 1800, 3600, 14400, 43200, 86400];

export const DNS_CHANGE_AREAS: Readonly<Record<DnsChangeKind, DnsChangeArea>> = {
  claimSubdomain: 'domains',
  suggestSubdomain: 'suggestions',
  addZone: 'domains',
  createGrant: 'domains',
  updateGrantAccess: 'domains',
  removeGrant: 'domains',
  assignDomain: 'domains',
  unassignDomain: 'domains',
  createDomain: 'domains',
  verifyDomain: 'domains',
  deleteDomain: 'domains',
  createRecord: 'records',
  updateRecord: 'records',
  deleteRecord: 'records',
};

/** What is forgotten when a view closes. */
export const DNS_VIEWS: Readonly<
  Record<DnsView, { readonly values: readonly DnsValueName[]; readonly areas: readonly DnsChangeArea[] }>
> = {
  service: { values: ['overview', 'zones'], areas: ['domains', 'suggestions'] },
  domains: { values: ['domains'], areas: ['domains'] },
  domain: { values: ['domain', 'assignable'], areas: ['domains'] },
  records: { values: ['records'], areas: ['records'] },
  ownDomainForm: { values: ['accounts', 'accountZones'], areas: [] },
};
