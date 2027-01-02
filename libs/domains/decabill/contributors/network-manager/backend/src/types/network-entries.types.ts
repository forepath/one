import type { NetworkFamily } from '@decabill/network-manager-api';

import type {
  NETWORK_BOND_HASH_POLICIES,
  NETWORK_BOND_LACP_RATES,
  NetworkBondMode,
} from '../constants/network-manager.constants';

/** Entries of network.conf (applied in this order: bonds, VLANs, addresses, routes, forwarding, NAT). */
export interface NetworkStateEntries {
  bonds?: readonly NetworkBondSpec[];
  vlans?: readonly NetworkVlanSpec[];
  addresses: readonly NetworkAddressSpec[];
  routes: readonly NetworkRouteSpec[];
  forwarding: { ipv4: boolean; ipv6: boolean };
  masquerades: readonly NetworkMasqueradeSpec[];
}

export interface NetworkRouteSpec {
  /** Destination network (the default route cannot be managed). */
  destination: string;
  gateway: string | null;
  interface: string | null;
  metric: number | null;
  family: NetworkFamily;
}

export interface NetworkAddressSpec {
  interface: string;
  /** Address with prefix (`203.0.113.10/32`). */
  address: string;
  family: NetworkFamily;
}

export interface NetworkMasqueradeSpec {
  /** Egress interface. */
  interface: string;
  /** Source network translated to the interface address. */
  source: string;
  family: NetworkFamily;
}

export type NetworkBondLacpRate = (typeof NETWORK_BOND_LACP_RATES)[number];

export type NetworkBondHashPolicy = (typeof NETWORK_BOND_HASH_POLICIES)[number];

/** Bond created by Decabill (network.conf line `bond`). */
export interface NetworkBondSpec {
  name: string;
  mode: NetworkBondMode;
  /** Member interfaces (at least one, in order). */
  members: string[];
  /** MII link monitoring interval in ms (0 = off). */
  miimon: number;
  /** Preferred member (active-backup, balance-tlb, balance-alb only). */
  primary: string | null;
  /** LACP rate (802.3ad only; null = kernel default `slow`). */
  lacpRate: NetworkBondLacpRate | null;
  /** Transmit hash policy (balance-xor, 802.3ad, balance-tlb only; null = kernel default `layer2`). */
  xmitHashPolicy: NetworkBondHashPolicy | null;
  mtu: number | null;
}

/** VLAN created by Decabill (network.conf line `vlan`). */
export interface NetworkVlanSpec {
  name: string;
  /** Ethernet-type interface carrying the tagged frames (physical, bond, gretap / VXLAN tunnel, ...). */
  parent: string;
  vlanId: number;
  mtu: number | null;
}

export interface NetworkBondInput {
  name?: unknown;
  mode?: unknown;
  members?: unknown;
  miimon?: unknown;
  primary?: unknown;
  lacpRate?: unknown;
  xmitHashPolicy?: unknown;
  mtu?: unknown;
}

export interface NetworkVlanInput {
  name?: unknown;
  parent?: unknown;
  vlanId?: unknown;
  mtu?: unknown;
}
