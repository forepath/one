import type {
  INTERCONNECT_CHANGE_STATUSES,
  INTERCONNECT_LINK_STATUSES,
  INTERCONNECT_MEMBER_KINDS,
  INTERCONNECT_MEMBER_ROLES,
  INTERCONNECT_MEMBER_STATUSES,
  INTERCONNECT_NETWORK_MODES,
  INTERCONNECT_PEERING_STATUSES,
  INTERCONNECT_POLICY_ACTIONS,
  INTERCONNECT_POLICY_DEFAULTS,
  INTERCONNECT_POLICY_ENDPOINT_KINDS,
  INTERCONNECT_POLICY_PROTOCOLS,
  INTERCONNECT_SUBNET_SOURCES,
  INTERCONNECT_SYNC_STATUSES,
  INTERCONNECT_TRANSPORTS,
  INTERCONNECT_UNDERLAYS,
} from '../constants/interconnect-model.constants';
import type { INTERCONNECT_CUSTOMER_ACCESS_VALUES } from '../constants/interconnect.constants';

export type InterconnectCustomerAccess = (typeof INTERCONNECT_CUSTOMER_ACCESS_VALUES)[number];

export type InterconnectTransport = (typeof INTERCONNECT_TRANSPORTS)[number];

export type InterconnectNetworkMode = (typeof INTERCONNECT_NETWORK_MODES)[number];

export type InterconnectPolicyDefault = (typeof INTERCONNECT_POLICY_DEFAULTS)[number];

export type InterconnectMemberKind = (typeof INTERCONNECT_MEMBER_KINDS)[number];

export type InterconnectMemberRole = (typeof INTERCONNECT_MEMBER_ROLES)[number];

export type InterconnectMemberStatus = (typeof INTERCONNECT_MEMBER_STATUSES)[number];

export type InterconnectSyncStatus = (typeof INTERCONNECT_SYNC_STATUSES)[number];

export type InterconnectUnderlay = (typeof INTERCONNECT_UNDERLAYS)[number];

export type InterconnectLinkStatus = (typeof INTERCONNECT_LINK_STATUSES)[number];

export type InterconnectSubnetSource = (typeof INTERCONNECT_SUBNET_SOURCES)[number];

export type InterconnectPolicyAction = (typeof INTERCONNECT_POLICY_ACTIONS)[number];

export type InterconnectPolicyProtocol = (typeof INTERCONNECT_POLICY_PROTOCOLS)[number];

export type InterconnectPolicyEndpointKind = (typeof INTERCONNECT_POLICY_ENDPOINT_KINDS)[number];

export type InterconnectPeeringStatus = (typeof INTERCONNECT_PEERING_STATUSES)[number];

export type InterconnectChangeStatus = (typeof INTERCONNECT_CHANGE_STATUSES)[number];
