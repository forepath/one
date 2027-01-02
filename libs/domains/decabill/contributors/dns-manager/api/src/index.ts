import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';

import type { DnsManagerApi } from './dns-manager.api';

export const DNS_MANAGER_API = contributorApi<DnsManagerApi>('dns-manager');
export type { DnsManagerApi } from './dns-manager.api';
export type {
  DnsDomainSigning,
  DnsDomainZone,
  DnsDomainZoneInput,
  DnsManagerActor,
  DnsRecordOwner,
  DnsServiceDomain,
  DnsServiceOverview,
  OwnedDnsRecord,
  OwnedDnsRecordInput,
} from './types/dns-manager.types';
