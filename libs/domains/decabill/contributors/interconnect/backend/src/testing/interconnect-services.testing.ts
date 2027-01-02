import type { InjectionToken } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { InterconnectCollectJob } from '../jobs/interconnect-collect.job';
import { InterconnectCollectService } from '../services/links/interconnect-collect.service';
import { InterconnectHostUsageService } from '../services/links/interconnect-host-usage.service';
import { InterconnectLinkEndpointsService } from '../services/links/interconnect-link-endpoints.service';
import { InterconnectLinkHealthService } from '../services/links/interconnect-link-health.service';
import { InterconnectLinksService } from '../services/links/interconnect-links.service';
import { InterconnectSamplesService } from '../services/links/interconnect-samples.service';
import { InterconnectTopologyService } from '../services/links/interconnect-topology.service';
import { InterconnectUnderlayService } from '../services/links/interconnect-underlay.service';
import { InterconnectBgpPeersService } from '../services/networks/interconnect-bgp-peers.service';
import { InterconnectExternalMembersService } from '../services/networks/interconnect-external-members.service';
import { InterconnectHistoryService } from '../services/networks/interconnect-history.service';
import { InterconnectMemberRulesService } from '../services/networks/interconnect-member-rules.service';
import { InterconnectMembersService } from '../services/networks/interconnect-members.service';
import { InterconnectNetworksService } from '../services/networks/interconnect-networks.service';
import { InterconnectPolicyService } from '../services/networks/interconnect-policy.service';
import { InterconnectRoutingService } from '../services/networks/interconnect-routing.service';
import { InterconnectServerMembersService } from '../services/networks/interconnect-server-members.service';
import { InterconnectSubnetsService } from '../services/networks/interconnect-subnets.service';
import { InterconnectUsesService } from '../services/networks/interconnect-uses.service';
import { InterconnectGatewayPeeringsService } from '../services/peerings/interconnect-gateway-peerings.service';
import { InterconnectPeeringEndService } from '../services/peerings/interconnect-peering-end.service';
import { InterconnectPeeringLookupService } from '../services/peerings/interconnect-peering-lookup.service';
import { InterconnectPeeringPrefixesService } from '../services/peerings/interconnect-peering-prefixes.service';
import { InterconnectPeeringsService } from '../services/peerings/interconnect-peerings.service';
import { InterconnectDesiredStateService } from '../services/reconcile/interconnect-desired-state.service';
import { InterconnectHostApplyService } from '../services/reconcile/interconnect-host-apply.service';
import { InterconnectJoinService } from '../services/reconcile/interconnect-join.service';
import { InterconnectMemberStatusService } from '../services/reconcile/interconnect-member-status.service';
import { InterconnectQueueService } from '../services/reconcile/interconnect-queue.service';
import { InterconnectReconcilerService } from '../services/reconcile/interconnect-reconciler.service';
import { InterconnectSecretDeliveryService } from '../services/reconcile/interconnect-secret-delivery.service';
import { InterconnectToolingService } from '../services/reconcile/interconnect-tooling.service';
import { InterconnectTransitSecretsService } from '../services/reconcile/interconnect-transit-secrets.service';

export interface InterconnectTestServices {
  networks: InterconnectNetworksService;
  serverMembers: InterconnectServerMembersService;
  externalMembers: InterconnectExternalMembersService;
  members: InterconnectMembersService;
  memberRules: InterconnectMemberRulesService;
  links: InterconnectLinksService;
  linkEndpoints: InterconnectLinkEndpointsService;
  subnets: InterconnectSubnetsService;
  policy: InterconnectPolicyService;
  routing: InterconnectRoutingService;
  bgpPeers: InterconnectBgpPeersService;
  history: InterconnectHistoryService;
  uses: InterconnectUsesService;
  gatewayPeerings: InterconnectGatewayPeeringsService;
  topology: InterconnectTopologyService;
  underlay: InterconnectUnderlayService;
  hostUsage: InterconnectHostUsageService;
  peerings: InterconnectPeeringsService;
  peeringPrefixes: InterconnectPeeringPrefixesService;
  peeringEnd: InterconnectPeeringEndService;
  peeringLookup: InterconnectPeeringLookupService;
  collect: InterconnectCollectService;
  job: InterconnectCollectJob;
  linkHealth: InterconnectLinkHealthService;
  samples: InterconnectSamplesService;
  reconciler: InterconnectReconcilerService;
  queue: InterconnectQueueService;
  joins: InterconnectJoinService;
  desiredState: InterconnectDesiredStateService;
  hostApply: InterconnectHostApplyService;
  secretDelivery: InterconnectSecretDeliveryService;
  tooling: InterconnectToolingService;
  memberStatus: InterconnectMemberStatusService;
}

const SERVICES = [
  InterconnectNetworksService,
  InterconnectServerMembersService,
  InterconnectExternalMembersService,
  InterconnectMembersService,
  InterconnectMemberRulesService,
  InterconnectLinksService,
  InterconnectLinkEndpointsService,
  InterconnectSubnetsService,
  InterconnectPolicyService,
  InterconnectRoutingService,
  InterconnectBgpPeersService,
  InterconnectHistoryService,
  InterconnectUsesService,
  InterconnectGatewayPeeringsService,
  InterconnectTopologyService,
  InterconnectUnderlayService,
  InterconnectHostUsageService,
  InterconnectPeeringsService,
  InterconnectPeeringPrefixesService,
  InterconnectPeeringEndService,
  InterconnectPeeringLookupService,
  InterconnectCollectService,
  InterconnectCollectJob,
  InterconnectLinkHealthService,
  InterconnectSamplesService,
  InterconnectReconcilerService,
  InterconnectQueueService,
  InterconnectJoinService,
  InterconnectDesiredStateService,
  InterconnectHostApplyService,
  InterconnectSecretDeliveryService,
  InterconnectToolingService,
  InterconnectMemberStatusService,
  InterconnectTransitSecretsService,
];

/** The services of Interconnect as the app creates them, with the given replacements. What is missing is empty. */
export async function createInterconnectServices(
  replacements: ReadonlyArray<readonly [InjectionToken, unknown]>,
): Promise<InterconnectTestServices> {
  const module = await Test.createTestingModule({
    providers: [...SERVICES, ...replacements.map(([provide, useValue]) => ({ provide, useValue }))],
  })
    .useMocker(() => ({}))
    .compile();

  return {
    networks: module.get(InterconnectNetworksService),
    serverMembers: module.get(InterconnectServerMembersService),
    externalMembers: module.get(InterconnectExternalMembersService),
    members: module.get(InterconnectMembersService),
    memberRules: module.get(InterconnectMemberRulesService),
    links: module.get(InterconnectLinksService),
    linkEndpoints: module.get(InterconnectLinkEndpointsService),
    subnets: module.get(InterconnectSubnetsService),
    policy: module.get(InterconnectPolicyService),
    routing: module.get(InterconnectRoutingService),
    bgpPeers: module.get(InterconnectBgpPeersService),
    history: module.get(InterconnectHistoryService),
    uses: module.get(InterconnectUsesService),
    gatewayPeerings: module.get(InterconnectGatewayPeeringsService),
    topology: module.get(InterconnectTopologyService),
    underlay: module.get(InterconnectUnderlayService),
    hostUsage: module.get(InterconnectHostUsageService),
    peerings: module.get(InterconnectPeeringsService),
    peeringPrefixes: module.get(InterconnectPeeringPrefixesService),
    peeringEnd: module.get(InterconnectPeeringEndService),
    peeringLookup: module.get(InterconnectPeeringLookupService),
    collect: module.get(InterconnectCollectService),
    job: module.get(InterconnectCollectJob),
    linkHealth: module.get(InterconnectLinkHealthService),
    samples: module.get(InterconnectSamplesService),
    reconciler: module.get(InterconnectReconcilerService),
    queue: module.get(InterconnectQueueService),
    joins: module.get(InterconnectJoinService),
    desiredState: module.get(InterconnectDesiredStateService),
    hostApply: module.get(InterconnectHostApplyService),
    secretDelivery: module.get(InterconnectSecretDeliveryService),
    tooling: module.get(InterconnectToolingService),
    memberStatus: module.get(InterconnectMemberStatusService),
  };
}
