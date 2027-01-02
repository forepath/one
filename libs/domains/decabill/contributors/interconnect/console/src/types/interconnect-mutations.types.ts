import type {
  InterconnectBgpPeer,
  InterconnectExternalMemberResult,
  InterconnectLink,
  InterconnectMember,
  InterconnectMemberRole,
  InterconnectNetworkDetail,
  InterconnectNetworkMode,
  InterconnectPeering,
  InterconnectPeeringInvitation,
  InterconnectPolicy,
  InterconnectPolicyAction,
  InterconnectPolicyDefault,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
  InterconnectRouting,
  InterconnectServiceOverview,
  InterconnectSubnet,
  InterconnectSubnetSource,
  InterconnectTransport,
  InterconnectUnderlay,
} from './interconnect.types';

/** Result of a write: the response body of the endpoint (null for 204). */
export type InterconnectMutationResult =
  | InterconnectNetworkDetail
  | InterconnectMember
  | InterconnectExternalMemberResult
  | InterconnectLink
  | InterconnectSubnet
  | InterconnectPolicy
  | InterconnectRouting
  | InterconnectBgpPeer
  | InterconnectPeering
  | InterconnectPeeringInvitation
  | InterconnectServiceOverview
  | { queued: boolean }
  | null;

export interface InterconnectNetworkInput {
  name?: string;
  description?: string;
  defaultTransport?: InterconnectTransport;
  defaultPolicy?: InterconnectPolicyDefault;
  mtu?: number | null;
  ipv4Cidr?: string;
  ipv6?: boolean;
}

export interface InterconnectExternalMemberInput {
  name: string;
  publicKey: string;
  role?: 'member';
  endpointHost?: string;
  listenPort?: number;
  pskEnabled?: boolean;
  presharedKey?: string;
}

export interface InterconnectPolicyRuleInput {
  action: InterconnectPolicyAction;
  protocol?: InterconnectPolicyProtocol;
  port?: string;
  sourceKind?: InterconnectPolicyEndpointKind;
  sourceRef?: string;
  destinationKind?: InterconnectPolicyEndpointKind;
  destinationRef?: string;
  comment?: string;
}

export interface InterconnectBgpPeerInput {
  memberId: string;
  peerAddress: string;
  peerAsn: number;
  bfd?: boolean;
  description?: string;
  password?: string;
}

/** One write against the Interconnect API (network-scoped requests carry the network id). */
export type InterconnectMutation =
  | { type: 'createNetwork'; input: InterconnectNetworkInput }
  | { type: 'updateNetwork'; networkId: string; input: InterconnectNetworkInput }
  | { type: 'deleteNetwork'; networkId: string }
  | {
      type: 'addServerMember';
      networkId: string;
      subscriptionId: string;
      itemId: string;
      name?: string;
      role?: InterconnectMemberRole;
    }
  | { type: 'addExternalMember'; networkId: string; input: InterconnectExternalMemberInput }
  | { type: 'updateMember'; networkId: string; memberId: string; name?: string; role?: InterconnectMemberRole }
  | { type: 'removeMember'; networkId: string; memberId: string }
  | {
      type: 'updateLink';
      networkId: string;
      linkId: string;
      transport?: InterconnectTransport | null;
      underlay?: InterconnectUnderlay | null;
      pskEnabled?: boolean;
      /** Pinned underlay address of side A / B; null chooses automatically. */
      endpointA?: string | null;
      endpointB?: string | null;
    }
  | { type: 'rotatePsk'; networkId: string; linkId: string; presharedKey?: string }
  | {
      type: 'addSubnet';
      networkId: string;
      memberId: string;
      cidr: string;
      metric?: number;
      source?: InterconnectSubnetSource;
    }
  | { type: 'updateSubnet'; networkId: string; subnetId: string; metric: number }
  | { type: 'removeSubnet'; networkId: string; subnetId: string }
  | {
      type: 'replacePolicy';
      networkId: string;
      defaultPolicy?: InterconnectPolicyDefault;
      rules: InterconnectPolicyRuleInput[];
    }
  | { type: 'updateRouting'; networkId: string; mode?: InterconnectNetworkMode; ospfArea?: string; bfd?: boolean }
  | { type: 'addBgpPeer'; networkId: string; input: InterconnectBgpPeerInput }
  | {
      type: 'updateBgpPeer';
      networkId: string;
      peerId: string;
      bfd?: boolean;
      description?: string;
      password?: string;
    }
  | { type: 'removeBgpPeer'; networkId: string; peerId: string }
  | { type: 'createPeering'; networkId: string; gatewayMemberId: string; prefixes: string[] }
  | {
      type: 'acceptPeering';
      networkId: string;
      token: string;
      gatewayMemberId: string;
      prefixes: string[];
    }
  | { type: 'updatePeering'; networkId: string; peeringId: string; prefixes: string[] }
  | { type: 'confirmPeeringPrefixes'; networkId: string; peeringId: string }
  | { type: 'rejectPeeringPrefixes'; networkId: string; peeringId: string }
  | { type: 'revokePeering'; networkId: string; peeringId: string }
  | { type: 'serviceRefresh' }
  | { type: 'serviceRetry' };

export type InterconnectMutationType = InterconnectMutation['type'];
