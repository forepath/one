import type {
  DnsZoneGrantRecord,
  DnsZoneHostingApi,
  DnsZoneRecord,
} from '@forepath/decabill/backend/util-contributor-host';

import type { DnsGrantView } from '../types/dns-manager.types';

/** Absolute name everything of a grant lives under. */
export const rootOfGrant = (grant: DnsZoneGrantRecord, zone: DnsZoneRecord): string =>
  grant.scope === 'zone' ? zone.name : `${grant.label}.${zone.name}`;

/** Takes a grant with its zone. `locked`: another service of the domain does not allow changes. */
export function toGrantView(
  grant: DnsZoneGrantRecord,
  hosting: Pick<DnsZoneHostingApi, 'requireProviderOrNull'>,
  asAdmin: boolean,
  locked = false,
): DnsGrantView {
  const { zone } = grant;

  if (!zone) {
    throw new Error(`DNS zone grant ${grant.id} has no zone loaded`);
  }

  return {
    id: grant.id,
    scope: grant.scope,
    label: grant.scope === 'subdomain' ? grant.label : null,
    root: rootOfGrant(grant, zone),
    access: grant.access,
    writable: asAdmin || (grant.access === 'write' && !locked),
    origin: grant.origin,
    zone: {
      id: zone.id,
      name: zone.name,
      kind: zone.kind,
      status: zone.status,
      nameservers: zone.nameservers ?? [],
      providerType: zone.providerType,
      providerName: hosting.requireProviderOrNull(zone.providerType)?.getDisplayName() ?? zone.providerType,
      inCustomerAccount: !!zone.customerDnsAccountId,
      lastVerifiedAt: zone.lastVerifiedAt ? new Date(zone.lastVerifiedAt).toISOString() : null,
    },
    createdAt: grant.createdAt,
  };
}
