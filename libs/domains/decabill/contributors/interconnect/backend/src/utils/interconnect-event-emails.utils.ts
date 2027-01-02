import type { CustomerEventEmailDetails } from '@forepath/decabill/backend/util-contributor-host';

import type { InterconnectPeeringEmail } from '../types/interconnect-events.types';

/** Email to the owner of a network. The name of the other network is missing when that network is gone. */
export function toEmailDetails(userId: string, email: InterconnectPeeringEmail): CustomerEventEmailDetails {
  const { networkName, peerNetworkName } = email;

  return { userId, context: { networkName, ...(peerNetworkName ? { peerNetworkName } : {}) } };
}
