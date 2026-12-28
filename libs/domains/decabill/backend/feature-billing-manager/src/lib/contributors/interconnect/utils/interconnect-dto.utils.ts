import type {
  InterconnectChangeDto,
  InterconnectLinkDto,
  InterconnectMemberDto,
  InterconnectNetworkDto,
  InterconnectPolicyRuleDto,
  InterconnectSubnetDto,
} from '../dto/interconnect.dto';
import type { InterconnectChangeEntity } from '../entities/interconnect-change.entity';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { InterconnectPolicyRuleEntity } from '../entities/interconnect-policy-rule.entity';
import type { InterconnectSubnetEntity } from '../entities/interconnect-subnet.entity';

import { linkIsUnencrypted } from './interconnect-topology.utils';

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function toMemberDto(member: InterconnectMemberEntity): InterconnectMemberDto {
  return {
    id: member.id,
    networkId: member.networkId,
    kind: member.kind,
    role: member.role,
    name: member.name,
    subscriptionId: member.subscriptionId,
    itemId: member.itemId,
    ipv4Address: member.ipv4Address,
    ipv6Address: member.ipv6Address,
    publicKey: member.publicKey,
    endpointHost: member.endpointHost,
    listenPort: member.listenPort,
    status: member.status,
    syncStatus: member.syncStatus,
    error: member.error,
    lastSyncedAt: iso(member.lastSyncedAt),
    createdAt: iso(member.createdAt) ?? new Date(0).toISOString(),
  };
}

/**
 * Who looks at a link: the members of the viewer's network (or service) and whether the viewer may change peering
 * links. Without a view (administrators) every field is returned.
 */
export interface InterconnectLinkView {
  /** Members of the viewer (its network's members, or the memberships of the viewed service). */
  localMemberIds: ReadonlySet<string>;
  /** Network of the viewer's end (peering links belong to the inviting network A). */
  networkIdOf: (memberId: string) => string | null;
  /** Network A of each peering (the inviting side manages the peering link). */
  peeringWriterNetworkId?: (peeringId: string) => string | null;
}

export function toLinkDto(link: InterconnectLinkEntity, view?: InterconnectLinkView): InterconnectLinkDto {
  const dto = fullLinkDto(link);

  if (!view || !link.peeringId) return dto;

  // A peering link: the other customer's end (member, network, underlay endpoint and port) stays hidden.
  const localIsA = view.localMemberIds.has(link.memberAId);
  const localIsB = view.localMemberIds.has(link.memberBId);

  if (!localIsA && !localIsB) return dto;

  const localMemberId = localIsA ? link.memberAId : link.memberBId;
  const networkId = view.networkIdOf(localMemberId) ?? link.networkId;
  const writer = view.peeringWriterNetworkId?.(link.peeringId) ?? link.networkId;

  return {
    ...dto,
    networkId,
    memberAId: localIsA ? link.memberAId : null,
    memberBId: localIsB ? link.memberBId : null,
    endpointA: localIsA ? link.endpointA : null,
    endpointB: localIsB ? link.endpointB : null,
    endpointPinA: localIsA ? (link.endpointPinA ?? null) : null,
    endpointPinB: localIsB ? (link.endpointPinB ?? null) : null,
    portA: localIsA ? link.portA : null,
    portB: localIsB ? link.portB : null,
    vni: null,
    readOnly: networkId !== writer,
  };
}

function fullLinkDto(link: InterconnectLinkEntity): InterconnectLinkDto {
  return {
    id: link.id,
    networkId: link.networkId,
    peeringId: link.peeringId,
    memberAId: link.memberAId,
    memberBId: link.memberBId,
    transport: link.transport,
    transportPinned: !!link.transportPinned,
    underlay: link.underlay,
    underlayPinned: !!link.underlayPinned,
    endpointA: link.endpointA,
    endpointB: link.endpointB,
    endpointPinA: link.endpointPinA ?? null,
    endpointPinB: link.endpointPinB ?? null,
    portA: link.portA,
    portB: link.portB,
    interfaceName: link.interfaceName,
    vni: link.vni,
    pskEnabled: link.pskEnabled,
    unencrypted: linkIsUnencrypted(link.transport),
    status: link.status,
    lastHandshakeAt: iso(link.lastHandshakeAt),
    rxBytes: link.rxBytes ?? 0,
    txBytes: link.txBytes ?? 0,
    lastCollectedAt: iso(link.lastCollectedAt),
    readOnly: false,
  };
}

export function toSubnetDto(subnet: InterconnectSubnetEntity): InterconnectSubnetDto {
  return {
    id: subnet.id,
    networkId: subnet.networkId,
    memberId: subnet.memberId,
    cidr: subnet.cidr,
    metric: subnet.metric,
    source: subnet.source,
    createdAt: iso(subnet.createdAt) ?? new Date(0).toISOString(),
  };
}

export function toPolicyRuleDto(rule: InterconnectPolicyRuleEntity): InterconnectPolicyRuleDto {
  return {
    action: rule.action,
    protocol: rule.protocol,
    port:
      rule.portFrom === null
        ? null
        : rule.portTo !== null && rule.portTo !== rule.portFrom
          ? `${rule.portFrom}-${rule.portTo}`
          : String(rule.portFrom),
    sourceKind: rule.sourceKind,
    sourceRef: rule.sourceRef,
    destinationKind: rule.destinationKind,
    destinationRef: rule.destinationRef,
    comment: rule.comment,
  };
}

export function toChangeDto(change: InterconnectChangeEntity): InterconnectChangeDto {
  return {
    id: change.id,
    networkId: change.networkId,
    memberId: change.memberId,
    kind: change.kind,
    status: change.status,
    details: change.details ?? {},
    error: change.error,
    asAdmin: change.asAdmin,
    createdAt: iso(change.createdAt) ?? new Date(0).toISOString(),
  };
}

export function toNetworkDto(
  network: InterconnectNetworkEntity,
  context: {
    members: readonly InterconnectMemberEntity[];
    links: readonly InterconnectLinkEntity[];
    peeringCount: number;
    readOnly: boolean;
    serviceRequired: boolean;
  },
): InterconnectNetworkDto {
  const members = context.members.filter((member) => member.networkId === network.id);
  const links = context.links.filter((link) => link.networkId === network.id);

  return {
    id: network.id,
    userId: network.userId,
    name: network.name,
    description: network.description,
    ipv4Cidr: network.ipv4Cidr,
    ipv6Cidr: network.ipv6Cidr,
    mode: network.mode,
    defaultTransport: network.defaultTransport,
    mtu: network.mtu,
    defaultPolicy: network.defaultPolicy,
    asn: network.asn,
    ospfArea: network.ospfArea,
    bfd: network.bfd,
    memberCount: members.length,
    externalMemberCount: members.filter((member) => member.kind === 'external').length,
    linkCount: links.length,
    linksUp: links.filter((link) => link.status === 'up').length,
    peeringCount: context.peeringCount,
    readOnly: context.readOnly,
    serviceRequired: context.serviceRequired,
    createdAt: iso(network.createdAt) ?? new Date(0).toISOString(),
    updatedAt: iso(network.updatedAt) ?? new Date(0).toISOString(),
  };
}
