import { Pipe, type PipeTransform } from '@angular/core';

import type { InterconnectWarning } from './interconnect.types';

function param(warning: InterconnectWarning, key: string): string {
  const value = warning.params?.[key];

  return value === undefined || value === null ? '' : String(value);
}

/** Localized texts of the API warning codes (`warnings[]` of detail, overview and device configuration). */
function warningTexts(): Record<string, (warning: InterconnectWarning) => string> {
  return {
    INTERCONNECT_EXTERNAL_WITHOUT_HUB: () =>
      $localize`:@@featureInterconnect-warningExternalWithoutHub:External devices need a server with the role hub or gateway to connect to.`,
    INTERCONNECT_WIREGUARD_UNAVAILABLE: () =>
      $localize`:@@featureInterconnect-warningWireguardUnavailable:WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN links.`,
    INTERCONNECT_FOREIGN_FRR_CONFIG: () =>
      $localize`:@@featureInterconnect-warningForeignFrrConfig:The server has an FRR configuration that Decabill did not write, so dynamic routing is off on this server.`,
    INTERCONNECT_FRR_PENDING: () =>
      $localize`:@@featureInterconnect-warningFrrPending:Dynamic routing waits for FRR to be installed on this server.`,
    INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS: () =>
      $localize`:@@featureInterconnect-warningMultipleDynamicNetworks:The server is in more than one network with dynamic routing; only the first one is used.`,
    INTERCONNECT_PSK_LOST: (warning) => {
      const link = param(warning, 'linkId');

      return $localize`:@@featureInterconnect-warningPskLost:The pre-shared key of link ${link}:link: is gone. Rotate it with the external device.`;
    },
    INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS: (warning) => {
      const link = param(warning, 'linkId');
      const cidr = param(warning, 'cidr');

      return $localize`:@@featureInterconnect-warningEndpointInAllowedIps:The range ${cidr}:cidr: of link ${link}:link: contains the address of the other end and is not routed through the link.`;
    },
    INTERCONNECT_NETWORK_MISSING: (warning) => {
      const member = param(warning, 'memberId');

      return $localize`:@@featureInterconnect-warningNetworkMissing:The network of member ${member}:member: no longer exists.`;
    },
    INTERCONNECT_PEER_MISSING: (warning) => {
      const link = param(warning, 'linkId');

      return $localize`:@@featureInterconnect-warningPeerMissing:The other member of link ${link}:link: no longer exists.`;
    },
    INTERCONNECT_PEER_KEY_UNKNOWN: (warning) => {
      const link = param(warning, 'linkId');

      return $localize`:@@featureInterconnect-warningPeerKeyUnknown:The public key of the other end of link ${link}:link: is not known yet.`;
    },
    INTERCONNECT_SERVER_KEY_UNKNOWN: (warning) => {
      const link = param(warning, 'linkId');

      return $localize`:@@featureInterconnect-warningServerKeyUnknown:The public key of the server of link ${link}:link: is not known yet. Download the configuration again once the server has joined.`;
    },
    INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING: (warning) => {
      const link = param(warning, 'linkId');
      const transport = param(warning, 'transport');

      return $localize`:@@featureInterconnect-warningUnderlayEndpointsMissing:Link ${link}:link: (${transport}:transport:) needs the addresses of both ends.`;
    },
    INTERCONNECT_ENDPOINT_PIN_STALE: (warning) => {
      const link = param(warning, 'linkId');
      const address = param(warning, 'address');

      return $localize`:@@featureInterconnect-warningEndpointPinStale:The pinned endpoint ${address}:address: of link ${link}:link: is no longer detected on the server. The endpoint is chosen automatically until you change the selection.`;
    },
    INTERCONNECT_SUBNET_UNREACHABLE: (warning) => {
      const cidr = param(warning, 'cidr');

      return $localize`:@@featureInterconnect-warningSubnetUnreachable:A server announces the subnet ${cidr}:cidr: but has no connection to it, so traffic to this subnet is lost. Connect the server to the subnet or announce it on the member it is behind.`;
    },
    INTERCONNECT_SUBNET_REJECTED: (warning) => {
      const cidr = param(warning, 'cidr');
      const conflict = param(warning, 'conflict');

      return $localize`:@@featureInterconnect-warningSubnetRejected:The announced subnet ${cidr}:cidr: overlaps ${conflict}:conflict: on a server and is not routed there.`;
    },
    INTERCONNECT_PEERING_PREFIX_REJECTED: (warning) => {
      const cidr = param(warning, 'cidr');
      const conflict = param(warning, 'conflict');

      return $localize`:@@featureInterconnect-warningPeeringPrefixRejected:The prefix ${cidr}:cidr: shared by a peering partner overlaps ${conflict}:conflict: on this server and is not routed here.`;
    },
  };
}

/** Localized text of a warning: known codes localized, else the API message (older APIs sent plain strings). */
export function interconnectWarningText(warning: InterconnectWarning | string | null | undefined): string {
  if (!warning) return '';

  if (typeof warning === 'string') return warning;

  return warningTexts()[warning.code]?.(warning) ?? warning.message;
}

/** `{{ warning | interconnectWarning }}` in the Interconnect templates. */
@Pipe({ name: 'interconnectWarning', standalone: true })
export class InterconnectWarningPipe implements PipeTransform {
  transform(warning: InterconnectWarning | string | null | undefined): string {
    return interconnectWarningText(warning);
  }
}
