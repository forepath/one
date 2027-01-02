import type { InterconnectWarning } from '../types/interconnect.types';

function param(warning: InterconnectWarning, key: string): string {
  const value = warning.params?.[key];

  return value === undefined || value === null ? '' : String(value);
}

/** Localized text of a warning code of the API (`warnings[]` of detail, overview and device configuration). */
function knownWarningText(warning: InterconnectWarning): string | null {
  switch (warning.code) {
    case 'INTERCONNECT_EXTERNAL_WITHOUT_HUB':
      return $localize`:@@interconnect-warningExternalWithoutHub:External devices need a server with the role hub or gateway to connect to.`;
    case 'INTERCONNECT_WIREGUARD_UNAVAILABLE':
      return $localize`:@@interconnect-warningWireguardUnavailable:WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN links.`;
    case 'INTERCONNECT_FOREIGN_FRR_CONFIG':
      return $localize`:@@interconnect-warningForeignFrrConfig:The server has an FRR configuration that Decabill did not write, so dynamic routing is off on this server.`;
    case 'INTERCONNECT_FRR_PENDING':
      return $localize`:@@interconnect-warningFrrPending:Dynamic routing waits for FRR to be installed on this server.`;
    case 'INTERCONNECT_MULTIPLE_DYNAMIC_NETWORKS':
      return $localize`:@@interconnect-warningMultipleDynamicNetworks:The server is in more than one network with dynamic routing; only the first one is used.`;

    case 'INTERCONNECT_PSK_LOST': {
      const link = param(warning, 'linkId');

      return $localize`:@@interconnect-warningPskLost:The pre-shared key of link ${link}:link: is gone. Rotate it with the external device.`;
    }

    case 'INTERCONNECT_ENDPOINT_IN_ALLOWED_IPS': {
      const link = param(warning, 'linkId');
      const cidr = param(warning, 'cidr');

      return $localize`:@@interconnect-warningEndpointInAllowedIps:The range ${cidr}:cidr: of link ${link}:link: contains the address of the other end and is not routed through the link.`;
    }

    case 'INTERCONNECT_NETWORK_MISSING': {
      const member = param(warning, 'memberId');

      return $localize`:@@interconnect-warningNetworkMissing:The network of member ${member}:member: no longer exists.`;
    }

    case 'INTERCONNECT_PEER_MISSING': {
      const link = param(warning, 'linkId');

      return $localize`:@@interconnect-warningPeerMissing:The other member of link ${link}:link: no longer exists.`;
    }

    case 'INTERCONNECT_PEER_KEY_UNKNOWN': {
      const link = param(warning, 'linkId');

      return $localize`:@@interconnect-warningPeerKeyUnknown:The public key of the other end of link ${link}:link: is not known yet.`;
    }

    case 'INTERCONNECT_SERVER_KEY_UNKNOWN': {
      const link = param(warning, 'linkId');

      return $localize`:@@interconnect-warningServerKeyUnknown:The public key of the server of link ${link}:link: is not known yet. Download the configuration again once the server has joined.`;
    }

    case 'INTERCONNECT_UNDERLAY_ENDPOINTS_MISSING': {
      const link = param(warning, 'linkId');
      const transport = param(warning, 'transport');

      return $localize`:@@interconnect-warningUnderlayEndpointsMissing:Link ${link}:link: (${transport}:transport:) needs the addresses of both ends.`;
    }

    case 'INTERCONNECT_ENDPOINT_PIN_STALE': {
      const link = param(warning, 'linkId');
      const address = param(warning, 'address');

      return $localize`:@@interconnect-warningEndpointPinStale:The pinned endpoint ${address}:address: of link ${link}:link: is no longer detected on the server. The endpoint is chosen automatically until you change the selection.`;
    }

    case 'INTERCONNECT_SUBNET_UNREACHABLE': {
      const cidr = param(warning, 'cidr');

      return $localize`:@@interconnect-warningSubnetUnreachable:A server announces the subnet ${cidr}:cidr: but has no connection to it, so traffic to this subnet is lost. Connect the server to the subnet or announce it on the member it is behind.`;
    }

    case 'INTERCONNECT_SUBNET_REJECTED': {
      const cidr = param(warning, 'cidr');
      const conflict = param(warning, 'conflict');

      return $localize`:@@interconnect-warningSubnetRejected:The announced subnet ${cidr}:cidr: overlaps ${conflict}:conflict: on a server and is not routed there.`;
    }

    case 'INTERCONNECT_PEERING_PREFIX_REJECTED': {
      const cidr = param(warning, 'cidr');
      const conflict = param(warning, 'conflict');

      return $localize`:@@interconnect-warningPeeringPrefixRejected:The prefix ${cidr}:cidr: shared by a peering partner overlaps ${conflict}:conflict: on this server and is not routed here.`;
    }

    default:
      return null;
  }
}

/** Localized text of a warning: known codes localized, else the API message (older APIs sent plain strings). */
export function interconnectWarningText(warning: InterconnectWarning | string | null | undefined): string {
  if (!warning) return '';

  if (typeof warning === 'string') return warning;

  return knownWarningText(warning) ?? warning.message;
}
