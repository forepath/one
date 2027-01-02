import type {
  InterconnectMemberRole,
  InterconnectNetworkMode,
  InterconnectPolicyAction,
  InterconnectPolicyDefault,
  InterconnectPolicyEndpointKind,
  InterconnectTransport,
  InterconnectUnderlay,
} from '../types/interconnect.types';

export function transportLabels(): Record<InterconnectTransport, string> {
  return {
    wireguard: 'WireGuard',
    gre: 'GRE',
    gretap: $localize`:@@interconnect-transportGretap:GRE (layer 2)`,
    vxlan: 'VXLAN',
  };
}

export function underlayLabels(): Record<InterconnectUnderlay, string> {
  return {
    private: $localize`:@@interconnect-underlayPrivate:Private network`,
    public: $localize`:@@interconnect-underlayPublic:Public internet`,
  };
}

export function modeLabels(): Record<InterconnectNetworkMode, string> {
  return {
    static: $localize`:@@interconnect-modeStatic:Static routes`,
    dynamic: $localize`:@@interconnect-modeDynamic:Dynamic routing (OSPF, BGP)`,
  };
}

export function roleLabels(): Record<InterconnectMemberRole, string> {
  return {
    member: $localize`:@@interconnect-roleMember:Member`,
    hub: $localize`:@@interconnect-roleHub:Hub`,
    gateway: $localize`:@@interconnect-roleGateway:Gateway`,
  };
}

export function policyDefaultLabels(): Record<InterconnectPolicyDefault, string> {
  return {
    allow: $localize`:@@interconnect-policyDefaultAllow:Allow all traffic in the network`,
    deny: $localize`:@@interconnect-policyDefaultDeny:Block everything not allowed by a rule`,
  };
}

export function policyActionLabels(): Record<InterconnectPolicyAction, string> {
  return {
    allow: $localize`:@@interconnect-actionAllow:Allow`,
    deny: $localize`:@@interconnect-actionDeny:Block`,
  };
}

export function endpointKindLabels(): Record<InterconnectPolicyEndpointKind, string> {
  return {
    any: $localize`:@@interconnect-endpointAny:Any`,
    member: $localize`:@@interconnect-endpointMember:Member`,
    subnet: $localize`:@@interconnect-endpointSubnet:Announced subnet`,
    cidr: $localize`:@@interconnect-endpointCidr:Address range`,
  };
}

/** Audit kinds of the change history (`<resource>.<action>`); unknown kinds show as they are. */
export function changeKindLabels(): Record<string, string> {
  return {
    'network.create': $localize`:@@interconnect-kindNetworkCreate:Network created`,
    'network.update': $localize`:@@interconnect-kindNetworkUpdate:Network changed`,
    'member.add': $localize`:@@interconnect-kindMemberAdd:Member added`,
    'member.update': $localize`:@@interconnect-kindMemberUpdate:Member changed`,
    'member.remove': $localize`:@@interconnect-kindMemberRemove:Member removed`,
    'link.update': $localize`:@@interconnect-kindLinkUpdate:Link changed`,
    'link.psk_rotate': $localize`:@@interconnect-kindLinkPskRotate:Pre-shared key rotated`,
    'subnet.create': $localize`:@@interconnect-kindSubnetCreate:Subnet announced`,
    'subnet.delete': $localize`:@@interconnect-kindSubnetDelete:Subnet removed`,
    'policy.replace': $localize`:@@interconnect-kindPolicyReplace:Traffic policy changed`,
    'host.sync': $localize`:@@interconnect-kindHostSync:Server configuration applied`,
    'routing.update': $localize`:@@interconnect-kindRoutingUpdate:Routing changed`,
    'bgp_peer.create': $localize`:@@interconnect-kindBgpPeerCreate:BGP neighbor added`,
    'bgp_peer.delete': $localize`:@@interconnect-kindBgpPeerDelete:BGP neighbor removed`,
  };
}
