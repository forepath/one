import {
  BOND_HASH_MODES,
  BOND_MEMBER_KINDS,
  BOND_PRIMARY_MODES,
  VLAN_PARENT_KINDS,
} from '../constants/network-links.constants';
import type { NetworkBondModeFields } from '../types/network-manager-tab.types';
import type {
  NetworkBond,
  NetworkBondMode,
  NetworkInterface,
  NetworkManagerOverview,
} from '../types/network-manager.types';

export function bondModeFields(mode: NetworkBondMode): NetworkBondModeFields {
  return {
    primary: BOND_PRIMARY_MODES.includes(mode),
    lacpRate: mode === '802.3ad',
    xmitHashPolicy: BOND_HASH_MODES.includes(mode),
  };
}

function kindOf(iface: Pick<NetworkInterface, 'kind' | 'loopback'>): string {
  return iface.kind ?? (iface.loopback ? 'loopback' : 'physical');
}

/**
 * Interfaces a bond can use: physical or dummy, not the primary interface, not managed by another add-on, not a member
 * of another bond, without VLANs. Members of the bond being edited stay selectable.
 */
export function bondMemberCandidates(
  overview: Pick<NetworkManagerOverview, 'interfaces' | 'bonds' | 'vlans'>,
  editing: Pick<NetworkBond, 'name' | 'members'> | null,
): NetworkInterface[] {
  const taken = new Set(
    (overview.bonds ?? []).filter((bond) => bond.name !== editing?.name).flatMap((bond) => bond.members),
  );
  const tagged = new Set((overview.vlans ?? []).map((vlan) => vlan.parent));

  return overview.interfaces.filter(
    (iface) =>
      editing?.members.includes(iface.name) ||
      (BOND_MEMBER_KINDS.includes(kindOf(iface)) &&
        !iface.primary &&
        !iface.owner &&
        !iface.master &&
        !taken.has(iface.name) &&
        !tagged.has(iface.name)),
  );
}

/** Interfaces a VLAN can be tagged on: Ethernet-type (incl. Layer-2 tunnels of other add-ons), no bond members. */
export function vlanParentCandidates(
  overview: Pick<NetworkManagerOverview, 'interfaces' | 'bonds'>,
): NetworkInterface[] {
  const bonds = new Set((overview.bonds ?? []).map((bond) => bond.name));

  return overview.interfaces.filter(
    (iface) => VLAN_PARENT_KINDS.includes(kindOf(iface)) && !(iface.master && bonds.has(iface.master)),
  );
}

/** Default VLAN name (`<parent>.<id>`), null when it would exceed the 15 characters of an interface name. */
export function defaultVlanName(parent: string, vlanId: number | null): string | null {
  if (!parent || vlanId === null) return null;

  const name = `${parent}.${vlanId}`;

  return name.length <= 15 ? name : null;
}
