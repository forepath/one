import type { NetworkHostState } from '@decabill/network-manager-api';

import { ETHERNET_INTERFACE_KINDS } from '../constants/network-detect.constants';
import { NO_INTERFACE_OWNER } from '../constants/network-owners.constants';
import type {
  NetworkAddressDto,
  NetworkBondDto,
  NetworkInterfaceDto,
  NetworkVlanDto,
} from '../dto/network-overview.dto';
import type { NetworkBondSpec, NetworkVlanSpec } from '../types/network-entries.types';
import type { FindInterfaceOwner, ManagedEntryRow } from '../types/network-overview.types';

export function buildInterfaceList(
  state: NetworkHostState,
  entries: readonly ManagedEntryRow[],
  findOwner: FindInterfaceOwner = NO_INTERFACE_OWNER,
): NetworkInterfaceDto[] {
  const managedAddresses = entries.filter((entry) => entry.kind === 'address');
  const decabillLinks = decabillLinkNames(entries);

  return state.interfaces.map((iface) => {
    const primary = iface.name === state.primaryInterface;
    let firstV4 = true;
    let firstV6 = true;
    const addresses = iface.addresses.map((address): NetworkAddressDto => {
      const cidr = `${address.address}/${address.prefixLength}`;
      const entry = managedAddresses.find(
        (candidate) => candidate.spec['interface'] === iface.name && candidate.spec['address'] === cidr,
      );
      let isProtected = false;

      if (primary && !entry && address.scope === 'global') {
        if (address.family === 'ipv4' && firstV4) {
          isProtected = true;
          firstV4 = false;
        } else if (address.family === 'ipv6' && firstV6) {
          isProtected = true;
          firstV6 = false;
        }
      }

      return {
        address: address.address,
        prefixLength: address.prefixLength,
        family: address.family,
        scope: address.scope,
        dynamic: address.dynamic,
        managed: !!entry,
        entryId: entry?.id ?? null,
        protected: isProtected,
        owner: entry?.owner ?? null,
      };
    });

    return {
      name: iface.name,
      kind: iface.kind ?? (iface.loopback ? 'loopback' : 'other'),
      origin: decabillLinks.has(iface.name) ? 'decabill' : 'system',
      master: iface.master ?? null,
      vlanId: iface.vlanId ?? null,
      parent: iface.parent ?? null,
      owner: findOwner(iface.name),
      state: iface.state,
      mac: iface.mac,
      mtu: iface.mtu,
      loopback: iface.loopback,
      primary,
      addresses,
      rxBytes: iface.rxBytes,
      txBytes: iface.txBytes,
      rxPackets: iface.rxPackets,
      txPackets: iface.txPackets,
    };
  });
}

/** Names of the bonds and VLANs the Network Manager created (customer / admin entries). */
export function decabillLinkNames(entries: readonly ManagedEntryRow[]): Set<string> {
  return new Set(
    entries
      .filter((entry) => (entry.kind === 'bond' || entry.kind === 'vlan') && !entry.owner)
      .map((entry) => String(entry.spec['name'])),
  );
}

/** Bonds: those of the server (members by `master`) merged with the Decabill entries (also when missing). */
export function buildBondList(state: NetworkHostState, entries: readonly ManagedEntryRow[]): NetworkBondDto[] {
  const bondEntries = entries.filter((entry) => entry.kind === 'bond' && !entry.owner);
  const result: NetworkBondDto[] = [];
  const seen = new Set<string>();

  for (const iface of state.interfaces) {
    if (iface.kind !== 'bond') continue;

    const entry = bondEntries.find((candidate) => candidate.spec['name'] === iface.name);
    const spec = entry?.spec as unknown as NetworkBondSpec | undefined;

    seen.add(iface.name);
    result.push({
      name: iface.name,
      origin: entry ? 'decabill' : 'system',
      entryId: entry?.id ?? null,
      mode: iface.bond?.mode ?? spec?.mode ?? null,
      members: state.interfaces.filter((member) => member.master === iface.name).map((member) => member.name),
      miimon: iface.bond?.miimon ?? spec?.miimon ?? null,
      primary: iface.bond?.primary ?? spec?.primary ?? null,
      lacpRate: spec ? spec.lacpRate : iface.bond?.mode === '802.3ad' ? (iface.bond?.lacpRate ?? null) : null,
      xmitHashPolicy: spec ? spec.xmitHashPolicy : (iface.bond?.xmitHashPolicy ?? null),
      mtu: iface.mtu,
      status: 'present',
      state: iface.state,
    });
  }

  for (const entry of bondEntries) {
    const spec = entry.spec as unknown as NetworkBondSpec;

    if (seen.has(spec.name)) continue;

    result.push({
      name: spec.name,
      origin: 'decabill',
      entryId: entry.id,
      mode: spec.mode,
      members: [...spec.members],
      miimon: spec.miimon,
      primary: spec.primary,
      lacpRate: spec.lacpRate,
      xmitHashPolicy: spec.xmitHashPolicy,
      mtu: spec.mtu,
      status: 'missing',
      state: null,
    });
  }

  return result;
}

/**
 * VLANs: those of the server merged with the Decabill entries. A Decabill VLAN whose parent does not exist (yet), e.g.
 * on an Interconnect tunnel that is still coming up, is `waiting_parent`, not an error; a parent that exists but cannot
 * carry VLANs any more (Layer 3, e.g. a tunnel switched to WireGuard) gives `parent_unsupported`.
 */
export function buildVlanList(state: NetworkHostState, entries: readonly ManagedEntryRow[]): NetworkVlanDto[] {
  const vlanEntries = entries.filter((entry) => entry.kind === 'vlan' && !entry.owner);
  const names = new Set(state.interfaces.map((iface) => iface.name));
  // A parent that turned Layer 3 (e.g. an Interconnect link switched to WireGuard) cannot carry the VLAN.
  const parentKinds = new Map(state.interfaces.map((iface) => [iface.name, iface.kind]));
  const result: NetworkVlanDto[] = [];
  const seen = new Set<string>();

  for (const iface of state.interfaces) {
    if (iface.kind !== 'vlan') continue;

    const entry = vlanEntries.find((candidate) => candidate.spec['name'] === iface.name);

    seen.add(iface.name);
    result.push({
      name: iface.name,
      origin: entry ? 'decabill' : 'system',
      entryId: entry?.id ?? null,
      parent: iface.parent ?? (entry ? String(entry.spec['parent']) : null),
      vlanId: iface.vlanId ?? (entry ? Number(entry.spec['vlanId']) : null),
      mtu: iface.mtu,
      status: 'present',
      state: iface.state,
    });
  }

  for (const entry of vlanEntries) {
    const spec = entry.spec as unknown as NetworkVlanSpec;

    if (seen.has(spec.name)) continue;

    result.push({
      name: spec.name,
      origin: 'decabill',
      entryId: entry.id,
      parent: spec.parent,
      vlanId: spec.vlanId,
      mtu: spec.mtu,
      status: !names.has(spec.parent)
        ? 'waiting_parent'
        : parentKinds.get(spec.parent) && !ETHERNET_INTERFACE_KINDS.includes(parentKinds.get(spec.parent) as never)
          ? 'parent_unsupported'
          : 'missing',
      state: null,
    });
  }

  return result;
}
