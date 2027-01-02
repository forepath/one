import type { FpcBadgeTone, FpcMenuItem, FpcTableState } from '@forepath/shared/frontend/ui-components';

import type { NetworkListLabels } from '../types/network-manager-tab.types';
import type { NetworkChangeStatus, NetworkRowOwner } from '../types/network-manager.types';

import { ipsModeLabels, ipsStatusStates } from './network-ips.labels';

/** Groups and entries of the list on the left. */
export const NETWORK_LIST_LABELS: NetworkListLabels = {
  groups: {
    firewall: $localize`:@@network-manager-groupFirewall:Firewall`,
    ips: 'IDS / IPS',
    interfaces: $localize`:@@network-manager-groupInterfaces:Interfaces`,
    routes: $localize`:@@network-manager-groupRoutes:Routes`,
    forwarding: $localize`:@@network-manager-groupForwarding:Forwarding / NAT`,
    history: $localize`:@@network-manager-groupHistory:History`,
  },
  views: {
    firewall: $localize`:@@network-manager-viewFirewall:Firewall rules`,
    ports: $localize`:@@network-manager-viewPorts:Listening ports`,
    ips: $localize`:@@network-manager-viewIps:Attack detection`,
    'ips-blocked': $localize`:@@network-manager-ipsBlocked:Blocked addresses`,
    'ips-allowlist': $localize`:@@network-manager-ipsAllowlist:Allowed addresses`,
    links: $localize`:@@network-manager-viewLinks:Bonds and VLANs`,
    routes: $localize`:@@network-manager-viewRoutes:Routing table`,
    policy: $localize`:@@network-manager-viewPolicy:Policy rules`,
    forwarding: $localize`:@@network-manager-viewForwarding:Forwarding and NAT`,
    history: $localize`:@@network-manager-viewHistory:Recent changes`,
  },
  active: $localize`:@@network-manager-active:Active`,
  inactive: $localize`:@@network-manager-inactive:Inactive`,
  noFirewall: $localize`:@@network-manager-noFirewall:No firewall active`,
  primary: $localize`:@@network-manager-primary:Primary`,
  up: $localize`:@@network-manager-up:Up`,
  down: $localize`:@@network-manager-down:Down`,
  forwardingOn: $localize`:@@network-manager-forwardingOn:Forwarding on`,
  forwardingOff: $localize`:@@network-manager-forwardingOff:Forwarding off`,
  ipsModes: ipsModeLabels(),
  ipsStatuses: ipsStatusStates(),
  pendingRollback: $localize`:@@network-manager-pendingRollback:Rollback pending`,
  decabill: $localize`:@@network-manager-originDecabill:Decabill`,
};

/** Words that several views use. */
export const NETWORK_LABELS = {
  actions: $localize`:@@network-manager-actionsAria:Actions`,
  add: {
    address: $localize`:@@network-manager-addAddress:Add address`,
    nat: $localize`:@@network-manager-addNat:Add NAT rule`,
    route: $localize`:@@network-manager-addRoute:Add route`,
    rule: $localize`:@@network-manager-addRule:Add rule`,
  },
  any: $localize`:@@network-manager-any:Any`,
  edit: $localize`:@@network-manager-edit:Edit`,
  missing: $localize`:@@network-manager-missingTitle:Not found on the server any more`,
  no: $localize`:@@network-manager-no:No`,
  remove: $localize`:@@network-manager-remove:Remove`,
  system: $localize`:@@network-manager-originSystem:System`,
  yes: $localize`:@@network-manager-yes:Yes`,
} as const;

/** Row menu of what can only be removed. */
export const NETWORK_REMOVE_MENU: readonly FpcMenuItem[] = [
  { id: 'delete', label: NETWORK_LABELS.remove, icon: 'trash', danger: true },
];
/** Row menu of bonds and VLANs that were created here. */
export const NETWORK_LINK_MENU: readonly FpcMenuItem[] = [
  { id: 'edit', label: NETWORK_LABELS.edit, icon: 'pencil' },
  ...NETWORK_REMOVE_MENU,
];

/** Headers of columns that several tables have. */
export const NETWORK_COLUMN_LABELS = {
  address: $localize`:@@network-manager-colAddress:Address`,
  family: $localize`:@@network-manager-colFamily:Family`,
  interface: $localize`:@@network-manager-colInterface:Interface`,
  managedBy: $localize`:@@network-manager-colManagedBy:Managed by`,
  name: $localize`:@@network-manager-colName:Name`,
  origin: $localize`:@@network-manager-colOrigin:Origin`,
  port: $localize`:@@network-manager-colPort:Port`,
  state: $localize`:@@network-manager-colState:State`,
} as const;

export const NETWORK_FAMILY_LABELS: Record<string, string> = {
  ipv4: 'IPv4',
  ipv6: 'IPv6',
  both: $localize`:@@network-manager-familyBoth:IPv4 and IPv6`,
};

export const NETWORK_CHANGE_STATUS_LABELS: Record<string, string> = {
  pending: $localize`:@@network-manager-statusPending:Applying`,
  applied: $localize`:@@network-manager-statusApplied:Applied`,
  rollback_pending: $localize`:@@network-manager-statusRollbackPending:Not confirmed`,
  rolled_back: $localize`:@@network-manager-statusRolledBack:Rolled back`,
  failed: $localize`:@@network-manager-statusFailed:Failed`,
};

export const NETWORK_CHANGE_KIND_LABELS: Record<string, string> = {
  'firewall.enable': $localize`:@@network-manager-kindFirewallEnable:Firewall enabled`,
  'firewall.disable': $localize`:@@network-manager-kindFirewallDisable:Firewall disabled`,
  'firewall_rule.create': $localize`:@@network-manager-kindRuleCreate:Rule added`,
  'firewall_rule.delete': $localize`:@@network-manager-kindRuleDelete:Rule removed`,
  'firewall_preset.apply': $localize`:@@network-manager-kindPresetApply:Preset applied`,
  'ips.update': $localize`:@@network-manager-kindIpsUpdate:IDS / IPS settings changed`,
  'ips.repair': $localize`:@@network-manager-kindIpsRepair:IDS / IPS restored`,
  'address.add': $localize`:@@network-manager-kindAddressAdd:Address added`,
  'address.remove': $localize`:@@network-manager-kindAddressRemove:Address removed`,
  'route.add': $localize`:@@network-manager-kindRouteAdd:Route added`,
  'route.remove': $localize`:@@network-manager-kindRouteRemove:Route removed`,
  'forwarding.set': $localize`:@@network-manager-kindForwarding:Forwarding changed`,
  'masquerade.add': $localize`:@@network-manager-kindNatAdd:NAT rule added`,
  'masquerade.remove': $localize`:@@network-manager-kindNatRemove:NAT rule removed`,
  'link.set': $localize`:@@network-manager-kindLink:Interface state changed`,
  'bond.create': $localize`:@@network-manager-kindBondCreate:Bond created`,
  'bond.update': $localize`:@@network-manager-kindBondUpdate:Bond changed`,
  'bond.delete': $localize`:@@network-manager-kindBondDelete:Bond removed`,
  'vlan.create': $localize`:@@network-manager-kindVlanCreate:VLAN created`,
  'vlan.update': $localize`:@@network-manager-kindVlanUpdate:VLAN changed`,
  'vlan.delete': $localize`:@@network-manager-kindVlanDelete:VLAN removed`,
};

export const NETWORK_INTERFACE_KIND_LABELS: Record<string, string> = {
  physical: $localize`:@@network-manager-kindPhysical:Physical`,
  bond: $localize`:@@network-manager-kindBond:Bond`,
  vlan: 'VLAN',
  bridge: $localize`:@@network-manager-kindBridge:Bridge`,
  dummy: $localize`:@@network-manager-kindDummy:Dummy`,
  loopback: 'Loopback',
  wireguard: 'WireGuard',
  vxlan: 'VXLAN',
  gretap: 'GRETAP',
  ip6gretap: 'IP6GRETAP',
  gre: 'GRE',
  ip6gre: 'IP6GRE',
  ipip: 'IPIP',
  sit: 'SIT',
  tun: 'TUN',
  tap: 'TAP',
  veth: 'veth',
  macvlan: 'macvlan',
};

/** "Managed by <module>": rows and interfaces of another add-on (e.g. Interconnect), never editable here. */
export function ownedTitle(owner: NetworkRowOwner): string {
  return $localize`:@@network-manager-ownedTitle:Managed by ${owner.label}:module:`;
}

/** Rules of a preset are switched or detached there. */
export function presetTitle(name: string): string {
  return $localize`:@@network-manager-presetRuleTitle:From the preset ${name}:preset:`;
}

export function interfaceKindLabel(kind: string | null | undefined): string {
  return kind ? (NETWORK_INTERFACE_KIND_LABELS[kind] ?? kind) : '-';
}

/** Who created an interface, a bond or a VLAN. */
export function linkOriginLabel(origin: string | undefined): string {
  return origin === 'decabill' ? NETWORK_LIST_LABELS.decabill : NETWORK_LABELS.system;
}

/** Who created a bond or a VLAN, as the state at the start of its row. */
export function linkOriginState(origin: string): FpcTableState {
  return origin === 'decabill'
    ? { label: NETWORK_LIST_LABELS.decabill, tone: 'success', icon: 'check2' }
    : { label: NETWORK_LABELS.system, tone: 'neutral', icon: 'lock' };
}

export function changeStatusTone(status: NetworkChangeStatus): FpcBadgeTone {
  switch (status) {
    case 'applied':
      return 'success';
    case 'rollback_pending':
    case 'pending':
      return 'warning';
    case 'rolled_back':
    case 'failed':
      return 'danger';
  }
}
