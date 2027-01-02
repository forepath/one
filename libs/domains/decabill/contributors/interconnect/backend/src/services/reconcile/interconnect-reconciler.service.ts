import {
  NETWORK_MANAGER_API,
  type NetworkHostState,
  type NetworkManagerApi,
  type NetworkManagerTarget,
} from '@decabill/network-manager-api';
import {
  ADDON_READINESS,
  type AddonReadinessApi,
  ProvisioningStatus,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { INTERCONNECT_MAX_HOST_WARNINGS } from '../../constants/interconnect-reconciler.constants';
import { INTERCONNECT_REQUIRED_MODULE_KEY } from '../../constants/interconnect.constants';
import type { InterconnectSummaryEntity } from '../../entities/interconnect-summary.entity';
import { InterconnectMembersRepository } from '../../repositories/interconnect-members.repository';
import { InterconnectSummariesRepository } from '../../repositories/interconnect-summaries.repository';
import type {
  InterconnectReconcileOptions,
  InterconnectReconcileOutcome,
} from '../../types/interconnect-reconcile.types';
import { findInterconnectRow } from '../../utils/interconnect-config.utils';
import { conflictMessage } from '../../utils/interconnect-errors.utils';
import { snapshotIp } from '../../utils/interconnect-owned-rows.utils';
import { interconnectWarning } from '../../utils/interconnect-warnings.utils';
import { unreachableSubnets } from '../../utils/state/interconnect-underlay-prefixes.utils';
import { cidrRange } from '../../utils/validation/interconnect-cidr.utils';
import { InterconnectTopologyService } from '../links/interconnect-topology.service';

import { InterconnectDesiredStateService } from './interconnect-desired-state.service';
import { InterconnectHostApplyService } from './interconnect-host-apply.service';
import { InterconnectMemberStatusService } from './interconnect-member-status.service';
import { InterconnectQueueService } from './interconnect-queue.service';
import { InterconnectToolingService } from './interconnect-tooling.service';

/**
 * Brings every server's mesh to its desired state: one host change per server (all its memberships, through the
 * Network Manager pipeline: lock, commit-confirm, rollback, history), owned Network Manager openings and forwarding,
 * transit-only pre-shared keys and BGP passwords. Triggered after API changes (debounced per server), by the
 * provisioning join and by the reconcile job. Idempotent: an unchanged desired state is no host change.
 */
@Injectable()
export class InterconnectReconcilerService {
  private readonly logger = new Logger(InterconnectReconcilerService.name);

  constructor(
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(NETWORK_MANAGER_API) private readonly networkManager: NetworkManagerApi,
    @Inject(ADDON_READINESS) private readonly addonReadiness: AddonReadinessApi,
    private readonly topology: InterconnectTopologyService,
    private readonly queue: InterconnectQueueService,
    private readonly desiredState: InterconnectDesiredStateService,
    private readonly hostApply: InterconnectHostApplyService,
    private readonly tooling: InterconnectToolingService,
    private readonly memberStatus: InterconnectMemberStatusService,
  ) {}

  onModuleInit(): void {
    this.queue.setReconcile(async (itemId) => await this.reconcileItem(itemId));
  }

  /** Desired state of one server onto its host (see the class comment). Never throws for host outcomes. */
  async reconcileItem(
    itemId: string,
    options: InterconnectReconcileOptions = {},
  ): Promise<InterconnectReconcileOutcome> {
    const members = (await this.membersRepository.listByItemId(itemId)).filter((member) => member.kind === 'server');
    const summary = await this.summariesRepository.findByItemId(itemId);
    const subscriptionId = members[0]?.subscriptionId ?? summary?.subscriptionId ?? null;

    if (!subscriptionId) return 'skipped';

    // A server without memberships only needs work when a host bundle is still applied (it left every network).
    if (members.length === 0 && (!summary?.toolingInstalled || summary.appliedHash === null)) return 'skipped';

    const subscription = await this.subscriptions.findById(subscriptionId);
    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!subscription || !item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference) {
      return 'skipped';
    }

    if (!findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId))) {
      return 'skipped';
    }

    if (item.suspendedAt) {
      await this.memberStatus.setStatuses(members, ['waiting', 'joining', 'active', 'failed'], 'unreachable', {
        error: 'The service is suspended',
        syncStatus: 'pending',
      });

      return 'unreachable';
    }

    const readiness = await this.addonReadiness.readinessOf(subscriptionId, itemId, INTERCONNECT_REQUIRED_MODULE_KEY);

    if (readiness !== 'ready') {
      await this.memberStatus.setStatuses(members, ['joining', 'failed', 'unreachable'], 'waiting', {
        error: readiness === 'failed' ? 'The network tooling could not be installed' : null,
        syncStatus: 'pending',
      });

      return 'waiting';
    }

    if (!summary?.toolingInstalled) {
      return await this.tooling.startToolingInstall(item, members, subscription.userId);
    }

    const target: NetworkManagerTarget = { subscriptionId, itemId };
    let hostState: NetworkHostState;

    try {
      hostState = await this.networkManager.detect(target);
    } catch (error: unknown) {
      await this.memberStatus.markSync(members, 'pending', 'The server could not be reached');
      this.logger.warn(`Interconnect detection of item ${itemId} failed: ${conflictMessage(error)}`);

      return 'unreachable';
    }

    const refreshed = await this.refreshHostSummary(item, summary, hostState);
    const localIds = members.map((member) => member.id);
    const changedLinks = await this.topology.refreshLinksOf(localIds);

    this.queue.trigger(changedLinks.itemIds.filter((id) => id !== itemId));

    const desired = await this.desiredState.computeDesiredState(itemId, members, refreshed);

    for (const subnet of unreachableSubnets(desired.ownSubnets, hostState.routes)) {
      desired.state.warnings.push(
        interconnectWarning('INTERCONNECT_SUBNET_UNREACHABLE', { subnetId: subnet.id, cidr: subnet.cidr }),
      );
    }

    // Host warnings (e.g. peering prefixes the import filter dropped) are shown in the service overview.
    const hostWarnings = desired.state.warnings.slice(0, INTERCONNECT_MAX_HOST_WARNINGS);

    if (JSON.stringify(hostWarnings) !== JSON.stringify(refreshed.hostWarnings ?? [])) {
      await this.summariesRepository.upsert(item.id, item.subscriptionId, { hostWarnings });
    }

    return await this.hostApply.apply(item, subscription.userId, members, refreshed, desired, options);
  }

  private async refreshHostSummary(
    item: ServiceRecord,
    summary: InterconnectSummaryEntity,
    state: NetworkHostState,
  ): Promise<InterconnectSummaryEntity> {
    const publicIpv4 = snapshotIp(item.serverInfoSnapshot, 4);
    const publicIpv6 =
      state.interfaces
        .filter((iface) => iface.name === state.primaryInterface)
        .flatMap((iface) => iface.addresses)
        .find((address) => address.family === 'ipv6' && address.scope === 'global')?.address ?? null;
    const primaryNetworks = [
      ...new Set(
        state.interfaces
          .filter((iface) => iface.name === state.primaryInterface)
          .flatMap((iface) => iface.addresses)
          .filter((address) => address.scope === 'global')
          .map((address) => cidrRange(`${address.address}/${address.prefixLength}`)?.cidr)
          .filter((cidr): cidr is string => !!cidr),
      ),
    ].slice(0, 32);
    const patch = {
      dockerDetected: state.dockerDetected,
      primaryNetworks,
      firewallBackend: state.activeBackend ?? state.defaultBackend,
      publicIpv4,
      publicIpv6,
      privateNetworks: state.privateNetworks.map((network) => ({
        interface: network.interface,
        cidr: network.cidr,
        address: network.address,
        family: network.family,
        providerMatch: network.providerMatch,
      })),
    };

    await this.summariesRepository.upsert(item.id, item.subscriptionId, patch);

    return { ...summary, ...patch };
  }
}
