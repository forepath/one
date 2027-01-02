import type { DnsGrantAccess } from '@forepath/decabill/backend/util-contributor-host';

export interface DnsManagerLimits {
  defaultAccess: DnsGrantAccess;
  recordQuota: number;
  subdomainLimit: number;
  allowCustomerZones: boolean;
}
