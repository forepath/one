import { INTERCONNECT_API } from '@decabill/interconnect-api';
import { HOST_TUNNELS, NETWORK_INTERFACE_OWNERS, NETWORK_MANAGER_API } from '@decabill/network-manager-api';
import {
  addon,
  alertRules,
  charts,
  defineDecabillContributor,
  navigationEntry,
  onSameService,
  portClaims,
  quickSearch,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { job, provideApi } from '@forepath/shared/backend/util-contributors';

import { INTERCONNECT_INTERFACE_PREFIX } from './constants/host/interconnect-host.constants';
import { INTERCONNECT_ALERT_RULES } from './constants/interconnect-alert-rules.constants';
import { INTERCONNECT_CONDITIONS } from './constants/interconnect-conditions.constants';
import { INTERCONNECT_PAGES } from './constants/interconnect-pages.constants';
import {
  INTERCONNECT_COLLECT_JOB,
  INTERCONNECT_DISPLAY_NAME,
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_RECONCILE_JOB,
  INTERCONNECT_TAB_ID,
} from './constants/interconnect.constants';
import { INTERCONNECT_SCOPES } from './constants/interconnect.scopes';
import { INTERCONNECT_SETTINGS } from './constants/interconnect.settings';
import { InterconnectAddon } from './contributions/interconnect.addon';
import { InterconnectCharts } from './contributions/interconnect.charts';
import { INTERCONNECT_QUICK_SEARCH } from './contributions/interconnect.quick-search';
import { InterconnectSummary } from './contributions/interconnect.summary';
import { AdminInterconnectLinksController } from './controllers/admin-interconnect-links.controller';
import { AdminInterconnectMembersController } from './controllers/admin-interconnect-members.controller';
import { AdminInterconnectNetworksController } from './controllers/admin-interconnect-networks.controller';
import { AdminInterconnectPeeringsController } from './controllers/admin-interconnect-peerings.controller';
import { AdminInterconnectRoutingController } from './controllers/admin-interconnect-routing.controller';
import { AdminInterconnectServiceController } from './controllers/admin-interconnect-service.controller';
import { InterconnectLinksController } from './controllers/interconnect-links.controller';
import { InterconnectMembersController } from './controllers/interconnect-members.controller';
import { InterconnectNetworksController } from './controllers/interconnect-networks.controller';
import { InterconnectPeeringsController } from './controllers/interconnect-peerings.controller';
import { InterconnectRoutingController } from './controllers/interconnect-routing.controller';
import { InterconnectServiceController } from './controllers/interconnect-service.controller';
import { InterconnectBgpPeerEntity } from './entities/interconnect-bgp-peer.entity';
import { InterconnectChangeEntity } from './entities/interconnect-change.entity';
import { InterconnectLinkEntity } from './entities/interconnect-link.entity';
import { InterconnectMemberEntity } from './entities/interconnect-member.entity';
import { InterconnectNetworkUseEntity } from './entities/interconnect-network-use.entity';
import { InterconnectNetworkEntity } from './entities/interconnect-network.entity';
import { InterconnectPeeringEntity } from './entities/interconnect-peering.entity';
import { InterconnectPolicyRuleEntity } from './entities/interconnect-policy-rule.entity';
import { InterconnectSubnetEntity } from './entities/interconnect-subnet.entity';
import { InterconnectSummaryEntity } from './entities/interconnect-summary.entity';
import { InterconnectUlaEntity } from './entities/interconnect-ula.entity';
import { INTERCONNECT_EVENTS } from './events/interconnect.events';
import { InterconnectCollectJob } from './jobs/interconnect-collect.job';
import { InterconnectReconcileJob } from './jobs/interconnect-reconcile.job';
import { InterconnectBgpPeersRepository } from './repositories/interconnect-bgp-peers.repository';
import { InterconnectChangesRepository } from './repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from './repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from './repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from './repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from './repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from './repositories/interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from './repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from './repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from './repositories/interconnect-summaries.repository';
import { InterconnectUlaRepository } from './repositories/interconnect-ula.repository';
import { InterconnectAccessService } from './services/interconnect-access.service';
import { InterconnectApiService } from './services/interconnect-api.service';
import { InterconnectAuditService } from './services/interconnect-audit.service';
import { InterconnectEventsService } from './services/interconnect-events.service';
import { InterconnectLifecycleService } from './services/interconnect-lifecycle.service';
import { InterconnectServiceOverviewService } from './services/interconnect-service-overview.service';
import { InterconnectCollectService } from './services/links/interconnect-collect.service';
import { InterconnectHostUsageService } from './services/links/interconnect-host-usage.service';
import { InterconnectLinkEndpointsService } from './services/links/interconnect-link-endpoints.service';
import { InterconnectLinkHealthService } from './services/links/interconnect-link-health.service';
import { InterconnectLinksService } from './services/links/interconnect-links.service';
import { InterconnectSamplesService } from './services/links/interconnect-samples.service';
import { InterconnectTopologyService } from './services/links/interconnect-topology.service';
import { InterconnectUnderlayService } from './services/links/interconnect-underlay.service';
import { InterconnectBgpPeersService } from './services/networks/interconnect-bgp-peers.service';
import { InterconnectExternalMembersService } from './services/networks/interconnect-external-members.service';
import { InterconnectHistoryService } from './services/networks/interconnect-history.service';
import { InterconnectMemberRulesService } from './services/networks/interconnect-member-rules.service';
import { InterconnectMembersService } from './services/networks/interconnect-members.service';
import { InterconnectNetworksService } from './services/networks/interconnect-networks.service';
import { InterconnectPolicyService } from './services/networks/interconnect-policy.service';
import { InterconnectRoutingService } from './services/networks/interconnect-routing.service';
import { InterconnectServerMembersService } from './services/networks/interconnect-server-members.service';
import { InterconnectSubnetsService } from './services/networks/interconnect-subnets.service';
import { InterconnectUsesService } from './services/networks/interconnect-uses.service';
import { InterconnectGatewayPeeringsService } from './services/peerings/interconnect-gateway-peerings.service';
import { InterconnectPeeringEndService } from './services/peerings/interconnect-peering-end.service';
import { InterconnectPeeringLookupService } from './services/peerings/interconnect-peering-lookup.service';
import { InterconnectPeeringPrefixesService } from './services/peerings/interconnect-peering-prefixes.service';
import { InterconnectPeeringsService } from './services/peerings/interconnect-peerings.service';
import { InterconnectDesiredStateService } from './services/reconcile/interconnect-desired-state.service';
import { InterconnectHostApplyService } from './services/reconcile/interconnect-host-apply.service';
import { InterconnectHostService } from './services/reconcile/interconnect-host.service';
import { InterconnectJoinService } from './services/reconcile/interconnect-join.service';
import { InterconnectMemberStatusService } from './services/reconcile/interconnect-member-status.service';
import { InterconnectQueueService } from './services/reconcile/interconnect-queue.service';
import { InterconnectReconcilerService } from './services/reconcile/interconnect-reconciler.service';
import { InterconnectSecretDeliveryService } from './services/reconcile/interconnect-secret-delivery.service';
import { InterconnectToolingService } from './services/reconcile/interconnect-tooling.service';
import { InterconnectTransitSecretsService } from './services/reconcile/interconnect-transit-secrets.service';

export default defineDecabillContributor({
  key: INTERCONNECT_MODULE_KEY,
  family: 'addon',
  displayName: INTERCONNECT_DISPLAY_NAME,
  apiVersion: 1,
  requires: [onSameService(NETWORK_MANAGER_API)],
  settings: INTERCONNECT_SETTINGS,
  scopes: INTERCONNECT_SCOPES,
  events: INTERCONNECT_EVENTS,
  entities: [
    InterconnectBgpPeerEntity,
    InterconnectChangeEntity,
    InterconnectLinkEntity,
    InterconnectMemberEntity,
    InterconnectNetworkUseEntity,
    InterconnectNetworkEntity,
    InterconnectPeeringEntity,
    InterconnectPolicyRuleEntity,
    InterconnectSubnetEntity,
    InterconnectSummaryEntity,
    InterconnectUlaEntity,
  ],
  controllers: [
    AdminInterconnectLinksController,
    AdminInterconnectMembersController,
    AdminInterconnectNetworksController,
    AdminInterconnectPeeringsController,
    AdminInterconnectRoutingController,
    AdminInterconnectServiceController,
    InterconnectLinksController,
    InterconnectMembersController,
    InterconnectNetworksController,
    InterconnectPeeringsController,
    InterconnectRoutingController,
    InterconnectServiceController,
  ],
  providers: [
    InterconnectBgpPeersRepository,
    InterconnectChangesRepository,
    InterconnectLinksRepository,
    InterconnectMembersRepository,
    InterconnectNetworkUsesRepository,
    InterconnectNetworksRepository,
    InterconnectPeeringsRepository,
    InterconnectPolicyRulesRepository,
    InterconnectSubnetsRepository,
    InterconnectSummariesRepository,
    InterconnectUlaRepository,
    InterconnectAccessService,
    InterconnectApiService,
    InterconnectAuditService,
    InterconnectEventsService,
    InterconnectLifecycleService,
    InterconnectServiceOverviewService,
    InterconnectCollectService,
    InterconnectHostUsageService,
    InterconnectLinkEndpointsService,
    InterconnectLinkHealthService,
    InterconnectLinksService,
    InterconnectSamplesService,
    InterconnectTopologyService,
    InterconnectUnderlayService,
    InterconnectBgpPeersService,
    InterconnectExternalMembersService,
    InterconnectHistoryService,
    InterconnectMemberRulesService,
    InterconnectMembersService,
    InterconnectNetworksService,
    InterconnectPolicyService,
    InterconnectRoutingService,
    InterconnectServerMembersService,
    InterconnectSubnetsService,
    InterconnectUsesService,
    InterconnectGatewayPeeringsService,
    InterconnectPeeringEndService,
    InterconnectPeeringLookupService,
    InterconnectPeeringPrefixesService,
    InterconnectPeeringsService,
    InterconnectDesiredStateService,
    InterconnectHostApplyService,
    InterconnectHostService,
    InterconnectJoinService,
    InterconnectMemberStatusService,
    InterconnectQueueService,
    InterconnectReconcilerService,
    InterconnectSecretDeliveryService,
    InterconnectToolingService,
    InterconnectTransitSecretsService,
  ],
  provides: [provideApi(INTERCONNECT_API, InterconnectApiService)],
  jobs: [
    job(INTERCONNECT_RECONCILE_JOB, {
      every: () => INTERCONNECT_SETTINGS.values.reconcileIntervalMs,
      run: InterconnectReconcileJob,
    }),
    job(INTERCONNECT_COLLECT_JOB, {
      every: () => INTERCONNECT_SETTINGS.values.collectIntervalMs,
      run: InterconnectCollectJob,
    }),
  ],
  contributes: [
    addon(InterconnectAddon),
    serviceTab({ id: INTERCONNECT_TAB_ID, label: INTERCONNECT_DISPLAY_NAME, order: 150 }),
    ...INTERCONNECT_PAGES.map((page) => navigationEntry(page)),
    ...INTERCONNECT_QUICK_SEARCH.map((source) => quickSearch(source)),
    charts(InterconnectCharts),
    serviceSummary(InterconnectSummary),
    alertRules(INTERCONNECT_ALERT_RULES),
    serviceConditions(INTERCONNECT_CONDITIONS),
    portClaims(InterconnectHostUsageService),
    NETWORK_INTERFACE_OWNERS({ prefix: INTERCONNECT_INTERFACE_PREFIX, label: INTERCONNECT_DISPLAY_NAME }),
    HOST_TUNNELS(InterconnectHostUsageService),
  ],
});
