import type { NetworkFirewallRuleSpec } from '@decabill/network-manager-api';

/**
 * Interfaces created and managed by other add-on modules, recognized by name prefix (e.g. Interconnect registers
 * `dic-`). The Network Manager shows them with their owner and never offers to manage them, without importing the
 * owning module. Modules register at module init; process-wide, first registration of a prefix wins.
 */

export interface NetworkRowOwner {
  /** Module key of the owner (`interconnect`). */
  module: string;
  /** Display name (`Interconnect`). */
  label: string;
}

export interface ManagedRuleRow {
  id: string;
  backend: string;
  spec: NetworkFirewallRuleSpec;
  isProtected: boolean;
  /** Owning module (rows created through the module API); null or absent = customer / admin rule. */
  owner?: NetworkRowOwner | null;
}

export interface ManagedEntryRow {
  id: string;
  kind: 'address' | 'route' | 'forwarding' | 'masquerade' | 'bond' | 'vlan';
  spec: Record<string, unknown>;
  /** Owning module (rows created through the module API); null or absent = customer / admin entry. */
  owner?: NetworkRowOwner | null;
}

export interface NetworkManagerSummaryView {
  toolingInstalled: boolean;
  firewallBackend: string | null;
  ruleCount: number;
  interfaceCount: number;
  dockerDetected: boolean;
  lastCollectedAt: string;
}

/** The other add-on that creates and manages an interface of this name, `null` for all others. */
export type FindInterfaceOwner = (name: string) => NetworkRowOwner | null;
