import type { FpcBadgeTone } from '@forepath/shared/frontend/ui-components';

import type {
  InterconnectChangeStatus,
  InterconnectLinkStatus,
  InterconnectMemberRole,
  InterconnectMemberStatus,
  InterconnectNetworkMode,
  InterconnectPeeringStatus,
  InterconnectPolicyAction,
  InterconnectPolicyDefault,
  InterconnectPolicyEndpointKind,
  InterconnectReadiness,
  InterconnectSyncStatus,
  InterconnectTransport,
  InterconnectUnderlay,
} from './interconnect.types';

/** Badge of a state: localized label, tone and icon. */
export interface InterconnectBadge {
  label: string;
  tone: FpcBadgeTone;
  icon: string;
}

export function transportLabels(): Record<InterconnectTransport, string> {
  return {
    wireguard: 'WireGuard',
    gre: 'GRE',
    gretap: $localize`:@@featureInterconnect-transportGretap:GRE (layer 2)`,
    vxlan: 'VXLAN',
  };
}

export function underlayLabels(): Record<InterconnectUnderlay, string> {
  return {
    private: $localize`:@@featureInterconnect-underlayPrivate:Private network`,
    public: $localize`:@@featureInterconnect-underlayPublic:Public internet`,
  };
}

export function modeLabels(): Record<InterconnectNetworkMode, string> {
  return {
    static: $localize`:@@featureInterconnect-modeStatic:Static routes`,
    dynamic: $localize`:@@featureInterconnect-modeDynamic:Dynamic routing (OSPF, BGP)`,
  };
}

export function roleLabels(): Record<InterconnectMemberRole, string> {
  return {
    member: $localize`:@@featureInterconnect-roleMember:Member`,
    hub: $localize`:@@featureInterconnect-roleHub:Hub`,
    gateway: $localize`:@@featureInterconnect-roleGateway:Gateway`,
  };
}

export function policyDefaultLabels(): Record<InterconnectPolicyDefault, string> {
  return {
    allow: $localize`:@@featureInterconnect-policyDefaultAllow:Allow all traffic in the network`,
    deny: $localize`:@@featureInterconnect-policyDefaultDeny:Block everything not allowed by a rule`,
  };
}

export function policyActionLabels(): Record<InterconnectPolicyAction, string> {
  return {
    allow: $localize`:@@featureInterconnect-actionAllow:Allow`,
    deny: $localize`:@@featureInterconnect-actionDeny:Block`,
  };
}

export function endpointKindLabels(): Record<InterconnectPolicyEndpointKind, string> {
  return {
    any: $localize`:@@featureInterconnect-endpointAny:Any`,
    member: $localize`:@@featureInterconnect-endpointMember:Member`,
    subnet: $localize`:@@featureInterconnect-endpointSubnet:Announced subnet`,
    cidr: $localize`:@@featureInterconnect-endpointCidr:Address range`,
  };
}

export function memberStatusBadge(status: InterconnectMemberStatus): InterconnectBadge {
  switch (status) {
    case 'waiting':
      return {
        label: $localize`:@@featureInterconnect-memberWaiting:Waiting for the Network add-on`,
        tone: 'neutral',
        icon: 'hourglass-split',
      };
    case 'joining':
      return { label: $localize`:@@featureInterconnect-memberJoining:Joining`, tone: 'info', icon: 'arrow-repeat' };
    case 'active':
      return { label: $localize`:@@featureInterconnect-memberActive:Active`, tone: 'success', icon: 'check2' };
    case 'failed':
      return { label: $localize`:@@featureInterconnect-memberFailed:Failed`, tone: 'danger', icon: 'x-octagon' };
    case 'leaving':
      return {
        label: $localize`:@@featureInterconnect-memberLeaving:Leaving`,
        tone: 'neutral',
        icon: 'box-arrow-right',
      };
    case 'unreachable':
      return {
        label: $localize`:@@featureInterconnect-memberUnreachable:Unreachable (service suspended or offline)`,
        tone: 'warning',
        icon: 'pause-circle',
      };
  }
}

export function syncStatusBadge(status: InterconnectSyncStatus): InterconnectBadge {
  switch (status) {
    case 'in_sync':
      return { label: $localize`:@@featureInterconnect-syncInSync:In sync`, tone: 'success', icon: 'check2' };
    case 'pending':
      return { label: $localize`:@@featureInterconnect-syncPending:Applying`, tone: 'info', icon: 'arrow-repeat' };
    case 'failed':
      return {
        label: $localize`:@@featureInterconnect-syncFailed:Not applied`,
        tone: 'danger',
        icon: 'exclamation-triangle',
      };
  }
}

export function linkStatusBadge(status: InterconnectLinkStatus): InterconnectBadge {
  switch (status) {
    case 'up':
      return { label: $localize`:@@featureInterconnect-linkUp:Up`, tone: 'success', icon: 'check2' };
    case 'down':
      return { label: $localize`:@@featureInterconnect-linkDown:Down`, tone: 'danger', icon: 'x-octagon' };
    case 'pending':
      return {
        label: $localize`:@@featureInterconnect-linkPending:Being set up`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'unknown':
      return { label: $localize`:@@featureInterconnect-linkUnknown:Unknown`, tone: 'neutral', icon: 'question-circle' };
  }
}

export function peeringStatusBadge(status: InterconnectPeeringStatus): InterconnectBadge {
  switch (status) {
    case 'pending':
      return {
        label: $localize`:@@featureInterconnect-peeringPending:Waiting for acceptance`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'active':
      return { label: $localize`:@@featureInterconnect-peeringActive:Active`, tone: 'success', icon: 'check2' };
    case 'revoked':
      return { label: $localize`:@@featureInterconnect-peeringRevoked:Revoked`, tone: 'neutral', icon: 'slash-circle' };
    case 'expired':
      return { label: $localize`:@@featureInterconnect-peeringExpired:Expired`, tone: 'neutral', icon: 'clock' };
  }
}

export function changeStatusBadge(status: InterconnectChangeStatus): InterconnectBadge {
  switch (status) {
    case 'pending':
      return { label: $localize`:@@featureInterconnect-changePending:Applying`, tone: 'info', icon: 'arrow-repeat' };
    case 'applied':
      return { label: $localize`:@@featureInterconnect-changeApplied:Applied`, tone: 'success', icon: 'check2' };
    case 'failed':
      return { label: $localize`:@@featureInterconnect-changeFailed:Failed`, tone: 'danger', icon: 'x-octagon' };
    case 'rolled_back':
      return {
        label: $localize`:@@featureInterconnect-changeRolledBack:Rolled back`,
        tone: 'warning',
        icon: 'arrow-counterclockwise',
      };
  }
}

export function readinessBadge(readiness: InterconnectReadiness): InterconnectBadge {
  switch (readiness) {
    case 'ready':
      return { label: $localize`:@@featureInterconnect-readinessReady:Ready`, tone: 'success', icon: 'check2' };
    case 'pending':
      return {
        label: $localize`:@@featureInterconnect-readinessPending:Installing`,
        tone: 'info',
        icon: 'hourglass-split',
      };
    case 'failed':
      return {
        label: $localize`:@@featureInterconnect-readinessFailed:Installation failed`,
        tone: 'danger',
        icon: 'x-octagon',
      };
  }
}

/** Unencrypted transport chip (GRE, gretap, VXLAN). */
export function unencryptedBadge(): InterconnectBadge {
  return {
    label: $localize`:@@featureInterconnect-unencrypted:Unencrypted`,
    tone: 'warning',
    icon: 'unlock',
  };
}

/** Audit kinds of the change history (`<resource>.<action>`); unknown kinds show as they are. */
export function changeKindLabels(): Record<string, string> {
  return {
    'network.create': $localize`:@@featureInterconnect-kindNetworkCreate:Network created`,
    'network.update': $localize`:@@featureInterconnect-kindNetworkUpdate:Network changed`,
    'member.add': $localize`:@@featureInterconnect-kindMemberAdd:Member added`,
    'member.update': $localize`:@@featureInterconnect-kindMemberUpdate:Member changed`,
    'member.remove': $localize`:@@featureInterconnect-kindMemberRemove:Member removed`,
    'link.update': $localize`:@@featureInterconnect-kindLinkUpdate:Link changed`,
    'link.psk_rotate': $localize`:@@featureInterconnect-kindLinkPskRotate:Pre-shared key rotated`,
    'subnet.create': $localize`:@@featureInterconnect-kindSubnetCreate:Subnet announced`,
    'subnet.delete': $localize`:@@featureInterconnect-kindSubnetDelete:Subnet removed`,
    'policy.replace': $localize`:@@featureInterconnect-kindPolicyReplace:Traffic policy changed`,
    'host.sync': $localize`:@@featureInterconnect-kindHostSync:Server configuration applied`,
    'routing.update': $localize`:@@featureInterconnect-kindRoutingUpdate:Routing changed`,
    'bgp_peer.create': $localize`:@@featureInterconnect-kindBgpPeerCreate:BGP neighbor added`,
    'bgp_peer.delete': $localize`:@@featureInterconnect-kindBgpPeerDelete:BGP neighbor removed`,
  };
}
