import { areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type {
  CustomerDnsAccountsApi,
  DnsZoneGrantsApi,
  DnsZoneHostingApi,
  DnsZoneOffersApi,
  DnsZonesApi,
  HostnameLeasesApi,
  HostnameRecordsApi,
  ServiceHostnamesApi,
} from './dns-api.types';

export const DNS_ZONES = areaToken<DnsZonesApi>('decabill', 'dns-zones');
export const DNS_ZONE_GRANTS = areaToken<DnsZoneGrantsApi>('decabill', 'dns-zone-grants');
export const DNS_ZONE_OFFERS = areaToken<DnsZoneOffersApi>('decabill', 'dns-zone-offers');
export const DNS_ZONE_HOSTING = areaToken<DnsZoneHostingApi>('decabill', 'dns-zone-hosting');
export const CUSTOMER_DNS_ACCOUNTS = areaToken<CustomerDnsAccountsApi>('decabill', 'customer-dns-accounts');
export const SERVICE_HOSTNAMES = areaToken<ServiceHostnamesApi>('decabill', 'service-hostnames');
export const HOSTNAME_LEASES = areaToken<HostnameLeasesApi>('decabill', 'hostname-leases');
export const HOSTNAME_RECORDS = areaToken<HostnameRecordsApi>('decabill', 'hostname-records');
