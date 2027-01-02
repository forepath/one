import type { NetworkMasqueradeDto } from '../dto/network-overview.dto';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import type {
  NetworkAddressSpec,
  NetworkBondSpec,
  NetworkMasqueradeSpec,
  NetworkRouteSpec,
  NetworkVlanSpec,
} from '../types/network-entries.types';
import type { ManagedEntryRow, NetworkRowOwner } from '../types/network-overview.types';

export function buildMasqueradeList(entries: readonly ManagedEntryRow[]): NetworkMasqueradeDto[] {
  return entries
    .filter((entry) => entry.kind === 'masquerade')
    .map((entry) => {
      const spec = entry.spec as unknown as NetworkMasqueradeSpec;

      return {
        id: entry.id,
        interface: spec.interface,
        source: spec.source,
        family: spec.family,
        owner: entry.owner ?? null,
      };
    });
}

/** Module owning the forwarding of each family (an owned forwarding entry), null when none. */
export function buildForwardingOwners(entries: readonly ManagedEntryRow[]): {
  ipv4: NetworkRowOwner | null;
  ipv6: NetworkRowOwner | null;
} {
  const owner = (family: 'ipv4' | 'ipv6'): NetworkRowOwner | null =>
    entries.find((entry) => entry.kind === 'forwarding' && entry.spec['family'] === family && entry.owner)?.owner ??
    null;

  return { ipv4: owner('ipv4'), ipv6: owner('ipv6') };
}

/** State file content of the managed entries (optionally with one more or one less entry). */
export function collectStateEntries(entries: readonly ManagedEntryRow[]): {
  bonds: NetworkBondSpec[];
  vlans: NetworkVlanSpec[];
  addresses: NetworkAddressSpec[];
  routes: NetworkRouteSpec[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  masquerades: NetworkMasqueradeSpec[];
} {
  return {
    bonds: entries.filter((entry) => entry.kind === 'bond').map((entry) => entry.spec as unknown as NetworkBondSpec),
    vlans: entries.filter((entry) => entry.kind === 'vlan').map((entry) => entry.spec as unknown as NetworkVlanSpec),
    addresses: entries
      .filter((entry) => entry.kind === 'address')
      .map((entry) => entry.spec as unknown as NetworkAddressSpec),
    routes: entries.filter((entry) => entry.kind === 'route').map((entry) => entry.spec as unknown as NetworkRouteSpec),
    forwarding: {
      ipv4: entries.some((entry) => entry.kind === 'forwarding' && entry.spec['family'] === 'ipv4'),
      ipv6: entries.some((entry) => entry.kind === 'forwarding' && entry.spec['family'] === 'ipv6'),
    },
    masquerades: entries
      .filter((entry) => entry.kind === 'masquerade')
      .map((entry) => entry.spec as unknown as NetworkMasqueradeSpec),
  };
}

export function toEntryRow(row: NetworkManagerEntryEntity): ManagedEntryRow {
  return { id: row.id, kind: row.kind, spec: row.spec };
}
