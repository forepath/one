import type { DnsGrantAccess } from '../../../dns/constants/dns.constants';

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
/** Customer zones per service (self-service). */
export const MAX_DNS_CUSTOMER_ZONES_PER_SERVICE = 5;
