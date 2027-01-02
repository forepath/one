import { DNS_GRANT_ACCESS_MODES, type DnsGrantAccess } from '@forepath/decabill/backend/util-contributor-host';

import {
  DEFAULT_DNS_GRANT_ACCESS,
  DEFAULT_DNS_RECORD_QUOTA,
  DEFAULT_DNS_SUBDOMAIN_LIMIT,
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  MAX_DNS_RECORD_QUOTA,
  MAX_DNS_SUBDOMAIN_LIMIT,
} from '../constants/dns-manager.constants';

export interface DnsManagerLimits {
  defaultAccess: DnsGrantAccess;
  recordQuota: number;
  subdomainLimit: number;
  allowCustomerZones: boolean;
}

/** Limits from the admin defaults of a catalog add-on (order-time values are never trusted for limits). */
export function resolveDnsManagerLimits(defaults: Record<string, string> | null | undefined): DnsManagerLimits {
  const values = defaults ?? {};

  return {
    defaultAccess: parseDnsAccess(
      values[DNS_MANAGER_CONFIG_DEFAULT_ACCESS]?.trim().toLowerCase(),
      DEFAULT_DNS_GRANT_ACCESS,
    ),
    recordQuota: parseLimit(values[DNS_MANAGER_CONFIG_RECORD_QUOTA], DEFAULT_DNS_RECORD_QUOTA, MAX_DNS_RECORD_QUOTA),
    subdomainLimit: parseLimit(
      values[DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT],
      DEFAULT_DNS_SUBDOMAIN_LIMIT,
      MAX_DNS_SUBDOMAIN_LIMIT,
    ),
    allowCustomerZones: ['true', '1', 'yes'].includes(
      values[DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES]?.trim().toLowerCase() ?? '',
    ),
  };
}

export function parseDnsAccess(raw: string | undefined | null, fallback: DnsGrantAccess): DnsGrantAccess {
  return (DNS_GRANT_ACCESS_MODES as readonly string[]).includes(raw ?? '') ? (raw as DnsGrantAccess) : fallback;
}

function parseLimit(raw: string | undefined, fallback: number, max: number): number {
  const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;

  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
}
