/** Parts of the host's answers about zones and DNS accounts that the add-on reads. */
export type DnsZoneKind = 'platform' | 'customer';
export type DnsZoneStatus = 'pending' | 'active' | 'error';
export type DnsGrantScope = 'zone' | 'subdomain';
export type DnsGrantAccess = 'read' | 'write';
export type DnsLabelMode = 'generated' | 'custom' | 'custom_or_generated';
export type DnsAccountMode = 'prohibited' | 'optional' | 'required';
export type DnsAccountStatus = 'unverified' | 'valid' | 'invalid';

/** Zone that staff can grant to a service. */
export interface DnsZone {
  id: string;
  name: string;
  kind: DnsZoneKind;
  allowCustomerSubdomains: boolean;
}

/** Own DNS account of the customer. */
export interface DnsAccount {
  id: string;
  name: string;
  providerName: string;
  status: DnsAccountStatus;
  isActive: boolean;
}

/** Zone that exists in an account at the provider. */
export interface DnsAccountZone {
  name: string;
  status: DnsZoneStatus;
  connected: boolean;
}
