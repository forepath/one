import type { FpcTableState } from '@forepath/shared/frontend/ui-components';

import type {
  NetworkFamily,
  NetworkManagerViewRef,
  NetworkManagerViewType,
  NetworkRuleAction,
  NetworkRuleProtocol,
} from './network-manager.types';
import type { NetworkIpsMode, NetworkIpsStatus } from './network-presets.types';

/** Action that is carried out after the person has confirmed it. */
export interface NetworkConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

export type NetworkIpsView = 'ips' | 'ips-blocked' | 'ips-allowlist';

export interface NetworkBondModeFields {
  primary: boolean;
  lacpRate: boolean;
  xmitHashPolicy: boolean;
}

export type NetworkGroupType = 'firewall' | 'ips' | 'interfaces' | 'routes' | 'forwarding' | 'history';

export interface NetworkRow {
  ref: NetworkManagerViewRef;
  title: string;
  meta: string | null;
  /** What marks the entry (primary, owner), shown as an icon with the label as its tooltip. */
  marker: { label: string; icon: string } | null;
  /** Counter at the end of the row. */
  count: number | null;
  /** Icon-only badge at the end of the row. */
  state: FpcTableState | null;
}

export interface NetworkGroup {
  type: NetworkGroupType;
  title: string;
  rows: NetworkRow[];
}

export interface NetworkListLabels {
  groups: Record<NetworkGroupType, string>;
  views: Record<Exclude<NetworkManagerViewType, 'interface'>, string>;
  /** Marker of bonds and VLANs created through Decabill. */
  decabill: string;
  active: string;
  inactive: string;
  noFirewall: string;
  primary: string;
  up: string;
  down: string;
  forwardingOn: string;
  forwardingOff: string;
  ipsModes: Record<NetworkIpsMode, string>;
  ipsStatuses: Record<NetworkIpsStatus, FpcTableState>;
  pendingRollback: string;
}

export interface EnablePortOption {
  port: number;
  protocol: 'tcp' | 'udp';
  process: string | null;
  /** SSH / node agent: always allowed, cannot be deselected. */
  locked: boolean;
  checked: boolean;
}

/** What the dialog for a new firewall rule holds. */
export interface NetworkRuleForm {
  action: NetworkRuleAction;
  protocol: NetworkRuleProtocol;
  port: string;
  source: string;
  family: NetworkFamily | 'both';
  comment: string;
  /** Empty: any interface. */
  inInterface: string;
  destination: string;
}

export interface NetworkRouteForm {
  destination: string;
  gateway: string;
  /** Empty: chosen by the server. */
  interface: string;
  metric: string;
}

/** Row in the list of addresses that are never blocked. */
export interface NetworkAllowedAddress {
  value: string;
  origin: string;
  /** Entered for this service, so it can be removed. */
  own: boolean;
}

/** What is special about the state of IDS / IPS. */
export interface NetworkIpsNotice {
  id: string;
  variant: 'info' | 'warning' | 'danger';
  message: string;
}
