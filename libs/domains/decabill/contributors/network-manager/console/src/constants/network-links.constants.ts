import type { NetworkBondHashPolicy, NetworkBondMode } from '../types/network-manager.types';

export const BOND_MODES: readonly NetworkBondMode[] = [
  'active-backup',
  'balance-rr',
  'balance-xor',
  'broadcast',
  '802.3ad',
  'balance-tlb',
  'balance-alb',
];
export const BOND_HASH_POLICIES: readonly NetworkBondHashPolicy[] = [
  'layer2',
  'layer2+3',
  'layer3+4',
  'encap2+3',
  'encap3+4',
];

/** Bond modes with a preferred member, a transmit hash policy and an LACP rate (mode-dependent fields). */
export const BOND_PRIMARY_MODES: readonly NetworkBondMode[] = ['active-backup', 'balance-tlb', 'balance-alb'];
export const BOND_HASH_MODES: readonly NetworkBondMode[] = ['balance-xor', '802.3ad', 'balance-tlb'];

/** Kinds that can join a bond / carry VLANs (the API checks again). */
export const BOND_MEMBER_KINDS: readonly string[] = ['physical', 'dummy'];
export const VLAN_PARENT_KINDS: readonly string[] = [
  'physical',
  'bond',
  'bridge',
  'dummy',
  'veth',
  'macvlan',
  'vxlan',
  'gretap',
  'ip6gretap',
  'tap',
];
