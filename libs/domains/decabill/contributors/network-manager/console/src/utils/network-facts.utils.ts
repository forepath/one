import type { FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import {
  interfaceKindLabel,
  linkOriginLabel,
  NETWORK_COLUMN_LABELS,
  NETWORK_LABELS,
  NETWORK_LIST_LABELS,
} from '../labels/network-manager.labels';
import type { NetworkInterface, NetworkManagerOverview } from '../types/network-manager.types';

import { formatBytes, isInterfaceUp } from './network-format.utils';

export function firewallFacts(overview: NetworkManagerOverview): FpcKeyValueItem[] {
  return [
    {
      key: 'activeFirewall',
      label: $localize`:@@network-manager-factActiveFirewall:Active firewall`,
      value: overview.firewall.active ?? NETWORK_LIST_LABELS.noFirewall,
    },
    {
      key: 'defaultPolicy',
      label: $localize`:@@network-manager-factDefaultPolicy:Incoming default`,
      value: overview.firewall.defaultIncomingPolicy ?? '-',
    },
    {
      key: 'installed',
      label: $localize`:@@network-manager-factInstalled:Installed firewalls`,
      value:
        overview.firewall.backends
          .map((backend) => (backend.detail ? `${backend.name} (${backend.detail})` : backend.name))
          .join(', ') || '-',
    },
    {
      key: 'protectedPorts',
      label: $localize`:@@network-manager-factProtectedPorts:Protected ports`,
      value: overview.protectedPorts.join(', '),
    },
    {
      key: 'networkStack',
      label: $localize`:@@network-manager-factNetworkStack:Network configuration`,
      value: overview.networkStack.join(', ') || '-',
    },
    { key: 'os', label: $localize`:@@network-manager-factOs:Operating system`, value: overview.os ?? '-' },
  ];
}

export function interfaceFacts(iface: NetworkInterface): FpcKeyValueItem[] {
  return [
    {
      key: 'kind',
      label: $localize`:@@network-manager-factKind:Type`,
      value: iface.vlanId
        ? `${interfaceKindLabel(iface.kind)} ${iface.vlanId} (${iface.parent ?? '-'})`
        : interfaceKindLabel(iface.kind),
    },
    {
      key: 'origin',
      label: NETWORK_COLUMN_LABELS.origin,
      value: iface.owner ? iface.owner.label : linkOriginLabel(iface.origin),
    },
    ...(iface.master
      ? [{ key: 'master', label: $localize`:@@network-manager-factMaster:Member of`, value: iface.master }]
      : []),
    {
      key: 'state',
      label: $localize`:@@network-manager-factState:State`,
      value: isInterfaceUp(iface) ? NETWORK_LIST_LABELS.up : NETWORK_LIST_LABELS.down,
    },
    {
      key: 'mac',
      label: $localize`:@@network-manager-factMac:MAC address`,
      value: iface.mac ?? '-',
      mono: true,
    },
    { key: 'mtu', label: 'MTU', value: iface.mtu !== null ? String(iface.mtu) : '-' },
    {
      key: 'primary',
      label: $localize`:@@network-manager-factPrimary:Primary interface`,
      value: iface.primary ? NETWORK_LABELS.yes : NETWORK_LABELS.no,
    },
    {
      key: 'received',
      label: $localize`:@@network-manager-factReceived:Received`,
      value: `${formatBytes(iface.rxBytes)} (${iface.rxPackets ?? 0})`,
    },
    {
      key: 'sent',
      label: $localize`:@@network-manager-factSent:Sent`,
      value: `${formatBytes(iface.txBytes)} (${iface.txPackets ?? 0})`,
    },
  ];
}
