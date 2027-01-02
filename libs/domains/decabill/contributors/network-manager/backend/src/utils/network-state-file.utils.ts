import type { NetworkChangeFile } from '@decabill/network-manager-api';

import { NETWORK_APPLY_COMMAND } from '../constants/network-apply-program.constants';
import { NETWORK_MANAGER_FIREWALL_FILE, NETWORK_MANAGER_STATE_FILE } from '../constants/network-manager.constants';
import type { NetworkBondSpec, NetworkStateEntries, NetworkVlanSpec } from '../types/network-entries.types';
import type { PlannedChange } from '../types/network-manager.types';
import type { ManagedEntryRow } from '../types/network-overview.types';

import { collectStateEntries } from './network-entry-list.utils';
import { applyProgramUpgradeCommand } from './network-tooling-scripts.utils';

/** network.conf line of a bond (`bond <name> <mode> <miimon> <primary> <lacp> <hash> <mtu> <members,...>`). */
export function renderBondLine(bond: NetworkBondSpec): string {
  // Mode defaults are written out, so a later change back to the default is applied too.
  const lacp = bond.mode === '802.3ad' ? (bond.lacpRate ?? 'slow') : '-';
  const hash = ['balance-xor', '802.3ad', 'balance-tlb'].includes(bond.mode) ? (bond.xmitHashPolicy ?? 'layer2') : '-';

  return [
    'bond',
    bond.name,
    bond.mode,
    String(bond.miimon),
    bond.primary ?? '-',
    lacp,
    hash,
    bond.mtu !== null ? String(bond.mtu) : '-',
    bond.members.join(','),
  ].join(' ');
}

/** network.conf line of a VLAN (`vlan <name> <parent> <id> <mtu>`). */
export function renderVlanLine(vlan: NetworkVlanSpec): string {
  return `vlan ${vlan.name} ${vlan.parent} ${vlan.vlanId} ${vlan.mtu !== null ? vlan.mtu : '-'}`;
}

/** network.conf: one validated entry per line (`bond`, `vlan`, `addr`, `route`, `forward`, `masq`). */
export function renderNetworkStateFile(entries: NetworkStateEntries): string {
  const lines = ['# Managed by Decabill (Network Manager). Changes made here are overwritten.'];

  for (const bond of entries.bonds ?? []) {
    lines.push(renderBondLine(bond));
  }

  for (const vlan of entries.vlans ?? []) {
    lines.push(renderVlanLine(vlan));
  }

  for (const address of entries.addresses) {
    lines.push(`addr ${address.interface} ${address.address}`);
  }

  for (const route of entries.routes) {
    lines.push(`route ${route.destination} ${route.gateway ?? '-'} ${route.interface ?? '-'} ${route.metric ?? '-'}`);
  }

  if (entries.forwarding.ipv4) lines.push('forward ipv4');

  if (entries.forwarding.ipv6) lines.push('forward ipv6');

  for (const masquerade of entries.masquerades) {
    lines.push(`masq ${masquerade.family} ${masquerade.interface} ${masquerade.source}`);
  }

  return `${lines.join('\n')}\n`;
}

/** Network state file entry of a change, plus the apply program run. */
export function networkStateFile(entries: NetworkStateEntries): NetworkChangeFile {
  return { path: NETWORK_MANAGER_STATE_FILE, content: renderNetworkStateFile(entries) };
}

export function firewallFile(content: string | null): NetworkChangeFile {
  return { path: NETWORK_MANAGER_FIREWALL_FILE, content };
}

/**
 * Bond / VLAN change: network.conf with the next entries; the apply program is brought up to date first (hosts
 * installed before bonds and VLANs). The rollback restores network.conf and re-applies it, which removes a new bond
 * or VLAN, re-creates a removed one and re-attaches released members.
 */
export function linkChange(params: {
  kind: string;
  details: Record<string, unknown>;
  next: ManagedEntryRow[];
  audit: PlannedChange['audit'];
  onApplied: () => Promise<void>;
}): PlannedChange {
  return {
    kind: params.kind,
    details: params.details,
    files: [networkStateFile(collectStateEntries(params.next))],
    apply: [applyProgramUpgradeCommand(), NETWORK_APPLY_COMMAND].join('\n'),
    rollback: NETWORK_APPLY_COMMAND,
    audit: params.audit,
    onApplied: params.onApplied,
  };
}
