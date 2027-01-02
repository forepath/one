import type { FpcKeyValueItem } from '@forepath/shared/frontend/ui-components';

import {
  ipsBuiltinReasonLabels,
  ipsModeLabels,
  ipsStatusStates,
  NETWORK_IPS_LABELS,
} from '../labels/network-ips.labels';
import type { NetworkAllowedAddress, NetworkIpsNotice } from '../types/network-manager-tab.types';
import type { NetworkIpsState } from '../types/network-presets.types';

export function ipsNotice(ips: NetworkIpsState): NetworkIpsNotice | null {
  switch (ips.status) {
    case 'off':
      return { id: 'off', variant: 'info', message: NETWORK_IPS_LABELS.offText };
    case 'installing':
      return { id: 'installing', variant: 'info', message: NETWORK_IPS_LABELS.installingText };
    case 'removing':
      return { id: 'removing', variant: 'info', message: NETWORK_IPS_LABELS.removingText };
    case 'failed':
      return {
        id: 'failed',
        variant: 'danger',
        message: [NETWORK_IPS_LABELS.failedText, ips.error].filter(Boolean).join(' '),
      };
    case 'active':
      return ips.live && !ips.live.running
        ? { id: 'stopped', variant: 'warning', message: NETWORK_IPS_LABELS.stoppedText }
        : null;
    default:
      return null;
  }
}

export function ipsFacts(ips: NetworkIpsState): FpcKeyValueItem[] {
  return [
    { key: 'status', label: NETWORK_IPS_LABELS.state, value: ipsStatusStates()[ips.status].label },
    { key: 'mode', label: NETWORK_IPS_LABELS.mode, value: ipsModeLabels()[ips.mode] },
    ...(ips.live
      ? [
          { key: 'blocked', label: NETWORK_IPS_LABELS.blocked, value: ips.live.blockedCount },
          { key: 'version', label: NETWORK_IPS_LABELS.version, value: ips.live.version ?? '-' },
        ]
      : []),
    ...(ips.preset ? [{ key: 'preset', label: NETWORK_IPS_LABELS.preset, value: ips.preset.name }] : []),
  ];
}

/** Addresses that are never blocked: the own ones, those of the preset and those that Decabill needs. */
export function allowedAddresses(ips: NetworkIpsState): NetworkAllowedAddress[] {
  const reasons = ipsBuiltinReasonLabels();

  return [
    ...ips.allowlist.map((value) => ({ value, origin: NETWORK_IPS_LABELS.own, own: true })),
    ...ips.presetAllowlist.map((value) => ({
      value,
      origin: ips.preset?.name ?? NETWORK_IPS_LABELS.preset,
      own: false,
    })),
    ...ips.builtinAllowlist.map(({ value, reason }) => ({ value, origin: reasons[reason] ?? reason, own: false })),
  ];
}

export function blockedEmptyText(ips: NetworkIpsState): string {
  if (ips.status !== 'active') return NETWORK_IPS_LABELS.offText;

  return ips.live ? NETWORK_IPS_LABELS.noBlocked : NETWORK_IPS_LABELS.noLive;
}
