import type { InterconnectErrorCode } from '../types/interconnect-errors.types';

/** Localized texts of the Interconnect API error codes (the API message is the fallback). */
export function interconnectErrorMessages(): Record<InterconnectErrorCode, string> {
  return {
    INTERCONNECT_READ_ONLY: $localize`:@@interconnect-errorReadOnly:Private networks are read-only for your account.`,
    INTERCONNECT_LIMIT_REACHED: $localize`:@@interconnect-errorLimitReached:The limit for this has been reached.`,
    INTERCONNECT_ADDRESS_CONFLICT: $localize`:@@interconnect-errorAddressConflict:The address range overlaps with another network or subnet.`,
    INTERCONNECT_POOL_EXHAUSTED: $localize`:@@interconnect-errorPoolExhausted:No free address range is left for a new network. Contact support.`,
    INTERCONNECT_HUB_REQUIRED: $localize`:@@interconnect-errorHubRequired:External devices need a server with the role hub or gateway in the network.`,
    INTERCONNECT_DYNAMIC_ROUTING_DISABLED: $localize`:@@interconnect-errorDynamicRoutingDisabled:Dynamic routing is not available.`,
    INTERCONNECT_FOREIGN_FRR_CONFIG: $localize`:@@interconnect-errorForeignFrrConfig:A server has an FRR configuration that Decabill did not write, so dynamic routing cannot be turned on.`,
    INTERCONNECT_DYNAMIC_NETWORK_CONFLICT: $localize`:@@interconnect-errorDynamicNetworkConflict:A server can be in only one network with dynamic routing. Remove it from the other dynamic network or use static routing.`,
    INTERCONNECT_PEERING_DISABLED: $localize`:@@interconnect-errorPeeringDisabled:Peering between networks is not available.`,
    INTERCONNECT_PEERING_INVALID: $localize`:@@interconnect-errorPeeringInvalid:The invitation is invalid, expired or has already been used.`,
    INTERCONNECT_PEERING_LINK_READ_ONLY: $localize`:@@interconnect-errorPeeringLinkReadOnly:This peering link is managed by the network that created the invitation.`,
    INTERCONNECT_PEERING_NO_PROPOSAL: $localize`:@@interconnect-errorPeeringNoProposal:The other side has no open prefix proposal (it may have been withdrawn or answered already).`,
    INTERCONNECT_TOOLING_MISSING: $localize`:@@interconnect-errorToolingMissing:The Interconnect tooling is not installed on this server yet.`,
    INTERCONNECT_WAITING_FOR_NETWORK_MANAGER: $localize`:@@interconnect-errorWaitingForNetworkManager:The server is waiting for the Network add-on to be ready.`,
    INTERCONNECT_WIREGUARD_UNAVAILABLE: $localize`:@@interconnect-errorWireguardUnavailable:WireGuard is not available on this server. Use GRE or VXLAN links instead.`,
    INTERCONNECT_ENDPOINT_INVALID: $localize`:@@interconnect-errorEndpointInvalid:The selected endpoint is not an address of this server. Reload the link and choose again.`,
    INTERCONNECT_ENDPOINT_UNREACHABLE: $localize`:@@interconnect-errorEndpointUnreachable:The two ends cannot reach each other over the selected endpoints. Choose addresses of the same family (and in the same private network for private addresses).`,
    INTERCONNECT_IN_USE: $localize`:@@interconnect-errorInUse:A swarm runs on this network. Let the server leave the swarm first, or dissolve the swarm.`,
  };
}

/**
 * HTTP errors carry `{ code?, message }`: a known code is shown localized (the API message is appended for limits,
 * which name the limit), else the API message; everything else falls back to a generic text.
 */
export function normalizeInterconnectError(error: unknown): string {
  const body = (error as { error?: { message?: unknown; code?: unknown } })?.error;
  const code = typeof body?.code === 'string' ? body.code : null;
  const apiMessage =
    typeof body?.message === 'string' && body.message.trim()
      ? body.message
      : Array.isArray(body?.message) && typeof body.message[0] === 'string'
        ? body.message[0]
        : null;
  const messages = interconnectErrorMessages() as Record<string, string>;

  if (code && messages[code]) {
    return code === 'INTERCONNECT_LIMIT_REACHED' && apiMessage ? `${messages[code]} (${apiMessage})` : messages[code];
  }

  if (apiMessage) return apiMessage;

  if (error instanceof Error) return error.message;

  if (typeof error === 'string') return error;

  return $localize`:@@interconnect-errorUnexpected:An unexpected error occurred.`;
}
