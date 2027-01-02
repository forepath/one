import { event } from '@forepath/shared/backend/util-contributors';

import {
  INTERCONNECT_PEERING_ACCEPTED_EMAIL,
  INTERCONNECT_PEERING_REVOKED_EMAIL,
} from '../constants/interconnect-emails.constants';
import {
  InterconnectLinkPayload,
  InterconnectMemberPayload,
  InterconnectNetworkPayload,
  InterconnectNetworkUpdatedPayload,
  InterconnectPeeringPayload,
} from '../dto/interconnect-events.dto';

const ACCESS = { scope: 'interconnect:read', webhook: true } as const;
const NETWORK = { ...ACCESS, payload: InterconnectNetworkPayload } as const;
const MEMBER = { ...ACCESS, payload: InterconnectMemberPayload } as const;
const LINK = { ...ACCESS, payload: InterconnectLinkPayload } as const;
const PEERING = {
  ...ACCESS,
  payload: InterconnectPeeringPayload,
  notice: { audience: 'customer', severity: 'info', params: ['peeringId', 'networkId', 'peerNetworkId'] },
} as const;

/**
 * Changes of networks are confirmed by the console that makes them. Members and links report problems as notices of the
 * service, which end by themselves. Both only go to webhooks here.
 */
export const INTERCONNECT_EVENTS = [
  event('interconnect_network.created', NETWORK),
  event('interconnect_network.updated', { ...ACCESS, payload: InterconnectNetworkUpdatedPayload }),
  event('interconnect_network.deleted', NETWORK),
  event('interconnect_member.joined', MEMBER),
  event('interconnect_member.left', MEMBER),
  event('interconnect_member.failed', MEMBER),
  event('interconnect_link.up', LINK),
  event('interconnect_link.down', LINK),
  event('interconnect_peering.requested', PEERING),
  event('interconnect_peering.accepted', { ...PEERING, email: INTERCONNECT_PEERING_ACCEPTED_EMAIL }),
  event('interconnect_peering.revoked', { ...PEERING, email: INTERCONNECT_PEERING_REVOKED_EMAIL }),
];
