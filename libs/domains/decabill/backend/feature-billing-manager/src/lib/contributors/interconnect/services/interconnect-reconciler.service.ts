import { createHash } from 'node:crypto';

import { isLiveAccessibleSubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend';
import { ConflictException, Injectable, Logger, Optional, type OnModuleDestroy } from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonRuntimeGuardService } from '../../../services/addon-runtime-guard.service';
import {
  NetworkManagerModuleApi,
  type NetworkManagerTarget,
} from '../../network-manager/services/network-manager-module-api.service';
import type {
  NetworkOwnedEntryInput,
  NetworkOwnedRuleInput,
} from '../../network-manager/services/network-manager.service';
import type { NetworkHostState } from '../../network-manager/utils/network-manager-overview.utils';
import {
  isValidationError,
  normalizeFirewallRule,
  type NetworkFirewallRuleSpec,
} from '../../network-manager/utils/network-manager-validation.utils';
import { sameRule } from '../../network-manager/utils/network-presets.utils';
import {
  INTERCONNECT_MODULE_KEY,
  INTERCONNECT_NM_OWNER_MODULE,
  INTERCONNECT_NOTICE_JOIN_FAILED,
  INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
  INTERCONNECT_RECOVERY_JOINED,
  INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE,
  INTERCONNECT_REQUIRED_MODULE_KEY,
  type InterconnectMemberStatus,
} from '../constants/interconnect.constants';
import { interconnectCollectConcurrency } from '../constants/interconnect.settings';
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectSubnetEntity } from '../entities/interconnect-subnet.entity';
import type { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';
import { InterconnectBgpPeersRepository } from '../repositories/interconnect-bgp-peers.repository';
import { InterconnectChangesRepository } from '../repositories/interconnect-changes.repository';
import { InterconnectLinksRepository } from '../repositories/interconnect-links.repository';
import { InterconnectMembersRepository } from '../repositories/interconnect-members.repository';
import { InterconnectNetworkUsesRepository } from '../repositories/interconnect-network-uses.repository';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { InterconnectPeeringsRepository } from '../repositories/interconnect-peerings.repository';
import { InterconnectPolicyRulesRepository } from '../repositories/interconnect-policy-rules.repository';
import { InterconnectSubnetsRepository } from '../repositories/interconnect-subnets.repository';
import { InterconnectSummariesRepository } from '../repositories/interconnect-summaries.repository';
import {
  computeHostDesiredState,
  hostUnderlayPrefixes,
  unreachableSubnets,
  type HostDesiredState,
  type InterconnectOwnedRule,
} from '../utils/interconnect-desired-state.utils';
import { INTERCONNECT_APPLY_COMMAND, buildInterconnectChangeFiles } from '../utils/interconnect-scripts.utils';
import { cidrRange } from '../utils/interconnect-validation.utils';
import { interconnectWarning } from '../utils/interconnect-warnings.utils';

import { findInterconnectRow } from './interconnect-access.service';
import { InterconnectEventsService } from './interconnect-events.service';
import { InterconnectHostService } from './interconnect-host.service';
import { InterconnectTopologyService } from './interconnect-topology.service';
import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

/** Outcome of one host reconciliation. */
export type InterconnectReconcileOutcome =
  /** Host change applied (commit-confirm through the Network Manager pipeline). */
  | 'applied'
  /** Desired state already on the host. */
  | 'in_sync'
  /** The Network Manager is not ready yet (members `waiting`). */
  | 'waiting'
  /** The Interconnect tooling installs (members `joining`). */
  | 'joining'
  /** Suspended or not reachable (members `unreachable` / sync pending). */
  | 'unreachable'
  /** Another change runs on the server; retried shortly. */
  | 'busy'
  | 'failed'
  /** Nothing to do (no live service, add-on inactive). */
  | 'skipped';

export interface InterconnectReconcileOptions {
  actorUserId?: string;
  asAdmin?: boolean;
}

const DEBOUNCE_MS = 1_500;
const BUSY_RETRY_MS = 30_000;
const JOIN_TIMEOUT_MS = 30 * 60_000;
const JOIN_INTERVAL_MS = 20_000;
/** Members that should become active once the host change is applied. */
const JOINABLE: readonly InterconnectMemberStatus[] = ['waiting', 'joining', 'failed', 'unreachable'];
/**
 * Brings every server's mesh to its desired state: one host change per server (all its memberships, through the
 * Network Manager pipeline: lock, commit-confirm, rollback, history), owned Network Manager openings and forwarding,
 * transit-only pre-shared keys and BGP passwords. Triggered after API changes (debounced per server), by the
 * provisioning join and by the reconcile job. Idempotent: an unchanged desired state is no host change.
 */
/** Host warnings kept per service (shown in the service overview). */
const INTERCONNECT_MAX_HOST_WARNINGS = 50;

@Injectable()
export class InterconnectReconcilerService implements OnModuleDestroy {
  private readonly logger = new Logger(InterconnectReconcilerService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly running = new Set<string>();
  private readonly rerun = new Set<string>();
  private readonly joins = new Map<string, AbortController>();
  private active = 0;
  private readonly waiters: (() => void)[] = [];

  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    private readonly membersRepository: InterconnectMembersRepository,
    private readonly linksRepository: InterconnectLinksRepository,
    private readonly subnetsRepository: InterconnectSubnetsRepository,
    private readonly policyRulesRepository: InterconnectPolicyRulesRepository,
    private readonly bgpPeersRepository: InterconnectBgpPeersRepository,
    private readonly peeringsRepository: InterconnectPeeringsRepository,
    private readonly changesRepository: InterconnectChangesRepository,
    private readonly summariesRepository: InterconnectSummariesRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly networkManager: NetworkManagerModuleApi,
    private readonly guards: AddonRuntimeGuardService,
    private readonly host: InterconnectHostService,
    private readonly topology: InterconnectTopologyService,
    private readonly secrets: InterconnectTransitSecretsService,
    private readonly events: InterconnectEventsService,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
    @Optional() private readonly usesRepository?: InterconnectNetworkUsesRepository,
  ) {}

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);

    this.timers.clear();

    for (const join of this.joins.values()) join.abort();

    this.joins.clear();
  }

  // ---- triggers ----

  /** Reconciles the servers soon (debounced per server, bounded concurrency, in the caller's tenant). */
  trigger(itemIds: Iterable<string>, delayMs = DEBOUNCE_MS): void {
    const tenantId = getTenantIdOrDefault();

    for (const itemId of new Set(itemIds)) {
      const key = `${tenantId}:${itemId}`;
      const existing = this.timers.get(key);

      if (existing) clearTimeout(existing);

      const timer = setTimeout(() => {
        this.timers.delete(key);
        void runWithTenantId(tenantId, () => this.runQueued(key, itemId));
      }, delayMs);

      timer.unref?.();
      this.timers.set(key, timer);
    }
  }

  /** Reconciles every server of a network (and the gateways of its active peerings). */
  async triggerNetwork(networkId: string): Promise<void> {
    this.trigger(await this.itemIdsOfNetworks([networkId]));
  }

  /** Server items of the networks and of the gateways of their active peerings. */
  async itemIdsOfNetworks(networkIds: readonly string[]): Promise<string[]> {
    const members = await this.membersRepository.findByNetworkIds(networkIds);
    const peerings = await this.peeringsRepository.findActiveByNetworkIds(networkIds);
    const gatewayIds = peerings.flatMap((peering) =>
      [peering.gatewayAMemberId, peering.gatewayBMemberId].filter((id): id is string => !!id),
    );
    const gateways = await this.membersRepository.findByIds(gatewayIds);

    return [...new Set([...members, ...gateways].map((member) => member.itemId).filter((id): id is string => !!id))];
  }

  /**
   * Non-blocking join after provisioning (decision 3): waits in the background for the Network Manager's readiness
   * (its install can take 20 minutes, longer than a config-change job may run), then reconciles the server (tooling
   * install, mesh). The reconcile job catches up when the process restarts meanwhile.
   */
  scheduleJoin(subscriptionId: string, itemId: string): void {
    const tenantId = getTenantIdOrDefault();
    const key = `${tenantId}:${itemId}`;

    this.joins.get(key)?.abort();

    const controller = new AbortController();

    this.joins.set(key, controller);
    void runWithTenantId(tenantId, async () => {
      try {
        const state = await this.guards.whenReady(subscriptionId, itemId, INTERCONNECT_REQUIRED_MODULE_KEY, {
          timeoutMs: JOIN_TIMEOUT_MS,
          intervalMs: JOIN_INTERVAL_MS,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (state === 'ready') await this.prepareItem(subscriptionId, itemId);
      } catch (error: unknown) {
        this.logger.warn(`Interconnect join of item ${itemId} failed: ${errorMessage(error)}`);
      } finally {
        if (this.joins.get(key) === controller) this.joins.delete(key);
      }
    });
  }

  /**
   * After the Network Manager is ready: installs the tooling (also without memberships, so the host key exists before
   * the server joins a network), else reconciles the server.
   */
  async prepareItem(subscriptionId: string, itemId: string): Promise<InterconnectReconcileOutcome> {
    const [subscription, item, summary] = await Promise.all([
      this.subscriptionsRepository.findById(subscriptionId),
      this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId),
      this.summariesRepository.findByItemId(itemId),
    ]);

    if (!subscription || !item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || item.suspendedAt) {
      return 'skipped';
    }

    if (!summary) await this.summariesRepository.upsert(itemId, subscriptionId, {});

    if (!summary?.toolingInstalled) {
      const members = (await this.membersRepository.findByItemId(itemId)).filter((member) => member.kind === 'server');

      return await this.startToolingInstall(item, members, subscription.userId);
    }

    return await this.reconcileItem(itemId);
  }

  cancelJoin(itemId: string): void {
    const key = `${getTenantIdOrDefault()}:${itemId}`;

    this.joins.get(key)?.abort();
    this.joins.delete(key);
  }

  /** Job: every server with a membership (and every server that still has a host bundle) of the tenant. */
  async reconcileTenant(): Promise<void> {
    const itemIds = await this.membersRepository.findDistinctItemIds();
    let next = 0;
    const workers = Array.from(
      { length: Math.max(1, Math.min(interconnectCollectConcurrency(), itemIds.length)) },
      async () => {
        while (next < itemIds.length) {
          const itemId = itemIds[next];

          next += 1;

          // Same per-server queue as triggered reconciles: never two reconciles of one server at a time.
          await this.runQueued(`${getTenantIdOrDefault()}:${itemId}`, itemId);
        }
      },
    );

    await Promise.all(workers);
    await this.resumePendingJoins(await this.summariesRepository.findWithoutTooling());
    await this.purgeEndedSummaries();
  }

  /**
   * Joins only live in process memory: after a restart (or a lost join) the job restarts the wait for every server
   * whose tooling is not installed yet. A join that is still running in this process is left alone.
   */
  private async resumePendingJoins(rows: ReadonlyArray<{ itemId: string; subscriptionId: string }>): Promise<void> {
    const tenantId = getTenantIdOrDefault();

    for (const row of rows) {
      if (this.joins.has(`${tenantId}:${row.itemId}`)) continue;

      const subscription = await this.subscriptionsRepository.findById(row.subscriptionId);

      // Rows of ended subscriptions (e.g. withdrawn after Interconnect was removed) are left over: deleted.
      if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) {
        await this.summariesRepository.deleteByItemId(row.itemId);
        continue;
      }

      // Only servers that still have Interconnect wait for their tooling.
      if (
        !findInterconnectRow(await this.subscriptionAddonsRepository.findActiveBySubscriptionId(row.subscriptionId))
      ) {
        continue;
      }

      this.scheduleJoin(row.subscriptionId, row.itemId);
    }
  }

  /** Summary rows of servers whose subscription ended (tooling installed, Interconnect removed before) are deleted. */
  private async purgeEndedSummaries(): Promise<void> {
    for (const row of await this.summariesRepository.findAllItems()) {
      const subscription = await this.subscriptionsRepository.findById(row.subscriptionId);

      if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) {
        await this.summariesRepository.deleteByItemId(row.itemId);
      }
    }
  }

  private async runQueued(key: string, itemId: string): Promise<void> {
    if (this.running.has(key)) {
      this.rerun.add(key);

      return;
    }

    this.running.add(key);
    await this.acquire();

    try {
      const outcome = await this.reconcileItem(itemId);

      if (outcome === 'busy') this.trigger([itemId], BUSY_RETRY_MS);
    } catch (error: unknown) {
      this.logger.warn(`Interconnect reconcile of item ${itemId} failed: ${errorMessage(error)}`);
    } finally {
      this.release();
      this.running.delete(key);

      if (this.rerun.delete(key)) this.trigger([itemId]);
    }
  }

  private async acquire(): Promise<void> {
    if (this.active < Math.max(1, interconnectCollectConcurrency())) {
      this.active += 1;

      return;
    }

    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.active += 1;
  }

  private release(): void {
    this.active = Math.max(0, this.active - 1);
    this.waiters.shift()?.();
  }

  // ---- reconciliation ----

  /** Desired state of one server onto its host (see the class comment). Never throws for host outcomes. */
  async reconcileItem(
    itemId: string,
    options: InterconnectReconcileOptions = {},
  ): Promise<InterconnectReconcileOutcome> {
    const members = (await this.membersRepository.findByItemId(itemId)).filter((member) => member.kind === 'server');
    const summary = await this.summariesRepository.findByItemId(itemId);
    const subscriptionId = members[0]?.subscriptionId ?? summary?.subscriptionId ?? null;

    if (!subscriptionId) return 'skipped';

    // A server without memberships only needs work when a host bundle is still applied (it left every network).
    if (members.length === 0 && (!summary?.toolingInstalled || summary.appliedHash === null)) return 'skipped';

    const subscription = await this.subscriptionsRepository.findById(subscriptionId);
    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!subscription || !item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference) {
      return 'skipped';
    }

    if (!findInterconnectRow(await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId))) {
      return 'skipped';
    }

    if (item.suspendedAt) {
      await this.setStatuses(members, ['waiting', 'joining', 'active', 'failed'], 'unreachable', {
        error: 'The service is suspended',
        syncStatus: 'pending',
      });

      return 'unreachable';
    }

    const readiness = await this.guards.readinessOf(subscriptionId, itemId, INTERCONNECT_REQUIRED_MODULE_KEY);

    if (readiness !== 'ready') {
      await this.setStatuses(members, ['joining', 'failed', 'unreachable'], 'waiting', {
        error: readiness === 'failed' ? 'The network tooling could not be installed' : null,
        syncStatus: 'pending',
      });

      return 'waiting';
    }

    if (!summary?.toolingInstalled) {
      return await this.startToolingInstall(item, members, subscription.userId);
    }

    const target: NetworkManagerTarget = { subscriptionId, itemId };
    let hostState: NetworkHostState;

    try {
      hostState = await this.networkManager.detect(target);
    } catch (error: unknown) {
      await this.markSync(members, 'pending', 'The server could not be reached');
      this.logger.warn(`Interconnect detection of item ${itemId} failed: ${errorMessage(error)}`);

      return 'unreachable';
    }

    const refreshed = await this.refreshHostSummary(item, summary, hostState);
    const localIds = members.map((member) => member.id);
    const changedLinks = await this.topology.refreshLinksOf(localIds);

    this.trigger(changedLinks.itemIds.filter((id) => id !== itemId));

    const desired = await this.desiredState(itemId, members, refreshed);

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

    return await this.apply(item, subscription.userId, members, refreshed, desired, options);
  }

  /** Desired host state from the database (all memberships of the server, peer networks of active peerings). */
  async desiredState(
    itemId: string,
    localMembers: readonly InterconnectMemberEntity[],
    summary: InterconnectSummaryEntity,
  ): Promise<DesiredHost> {
    const localNetworkIds = [...new Set(localMembers.map((member) => member.networkId))];
    const localIds = localMembers.map((member) => member.id);
    const peerings = await this.peeringsRepository.findActiveByNetworkIds(localNetworkIds);
    const networkIds = [
      ...new Set([
        ...localNetworkIds,
        ...peerings.flatMap((peering) => [peering.networkAId, peering.networkBId].filter((id): id is string => !!id)),
      ]),
    ];
    const [networks, members, networkLinks, ownLinks, subnets, policyRules, bgpPeers] = await Promise.all([
      this.networksRepository.findByIds(networkIds),
      this.membersRepository.findByNetworkIds(networkIds),
      this.linksRepository.findByNetworkIds(localNetworkIds),
      this.linksRepository.findByMemberIds(localIds),
      this.subnetsRepository.findByNetworkIds(networkIds),
      this.policyRulesRepository.findByNetworkIds(localNetworkIds),
      this.bgpPeersRepository.findByMemberIds(localIds),
    ]);
    const links = [...new Map([...networkLinks, ...ownLinks].map((link) => [link.id, link])).values()];
    const localIdSet = new Set(localIds);
    const frrUsable = !summary.frrForeign;
    const state = computeHostDesiredState({
      itemId,
      networks,
      members,
      links,
      subnets: subnets.map((subnet) => ({
        ...subnet,
        interface: localIdSet.has(subnet.memberId)
          ? (summary.privateNetworks.find((network) => cidrRange(network.cidr)?.cidr === cidrRange(subnet.cidr)?.cidr)
              ?.interface ?? null)
          : null,
      })),
      policyRules,
      networkUses: (await this.usesRepository?.findByNetworkIds(localNetworkIds)) ?? [],
      peerings,
      bgpPeers,
      underlayPrefixes: hostUnderlayPrefixes(summary),
      exactInterfaceOpenings: summary.firewallBackend === 'firewalld',
      dockerDetected: summary.dockerDetected,
    });
    const needsFrr = !!state.frr && frrUsable && !summary.frrInstalled;

    if (state.frr && (!frrUsable || !summary.frrInstalled)) {
      state.warnings.push(
        interconnectWarning(frrUsable ? 'INTERCONNECT_FRR_PENDING' : 'INTERCONNECT_FOREIGN_FRR_CONFIG'),
      );
      state.frr = null;
    }

    if (!summary.wireguardAvailable && state.links.some((link) => link.transport === 'wireguard')) {
      state.warnings.push(interconnectWarning('INTERCONNECT_WIREGUARD_UNAVAILABLE'));
    }

    return {
      state,
      links,
      members,
      needsFrr,
      ownSubnets: subnets.filter((subnet) => localIdSet.has(subnet.memberId)),
    };
  }

  /**
   * Whether the server runs exactly what the database wants now (links, traffic policy, openings): the last confirmed
   * change is compared with the desired state, the server is not contacted.
   */
  async isApplied(itemId: string): Promise<boolean> {
    const members = (await this.membersRepository.findByItemId(itemId)).filter((member) => member.kind === 'server');
    const summary = await this.summariesRepository.findByItemId(itemId);
    const subscriptionId = members[0]?.subscriptionId;

    if (!subscriptionId || !summary?.appliedHash) return false;

    const { state } = await this.desiredState(itemId, members, summary);
    const owned = await this.networkManager.listOwned({ subscriptionId, itemId }, INTERCONNECT_NM_OWNER_MODULE);

    return hostBundleHash(state, planOwnedRows(state, owned).desiredKeys) === summary.appliedHash;
  }

  private async apply(
    item: SubscriptionItemEntity,
    ownerUserId: string,
    localMembers: readonly InterconnectMemberEntity[],
    summary: InterconnectSummaryEntity,
    desired: DesiredHost,
    options: InterconnectReconcileOptions,
  ): Promise<InterconnectReconcileOutcome> {
    const target: NetworkManagerTarget = { subscriptionId: item.subscriptionId, itemId: item.id };
    const { state } = desired;

    // Dynamic routing: FRR on demand (minutes; this runs in the background).
    if (desired.needsFrr) {
      const frr = await this.host.installFrr(item).catch(() => 'unavailable' as const);

      await this.summariesRepository.upsert(item.id, item.subscriptionId, {
        frrInstalled: frr === 'ready',
        frrForeign: frr === 'foreign',
      });

      // The desired state was computed without FRR (not installed yet): reconcile again with it instead of applying
      // the stale bundle (its hash would then hide the missing FRR configuration).
      if (frr === 'ready') {
        this.trigger([item.id]);

        return 'waiting';
      }
    }

    const secrets = await this.transitSecrets(state, desired.links, desired.members, localMembers);
    const owned = await this.networkManager.listOwned(target, INTERCONNECT_NM_OWNER_MODULE);
    const ownedPlan = planOwnedRows(state, owned);
    const hash = hostBundleHash(state, ownedPlan.desiredKeys);
    const hasSecrets = Object.keys(secrets.psks).length > 0 || Object.keys(secrets.bgpPasswords).length > 0;

    if (hash === summary.appliedHash && !hasSecrets && ownedPlan.empty) {
      await this.markActive(localMembers, ownerUserId);

      return 'in_sync';
    }

    const files = buildInterconnectChangeFiles(state, secrets);
    const changes = await Promise.all(
      localMembers.map((member) =>
        this.changesRepository.create({
          networkId: member.networkId,
          memberId: member.id,
          kind: 'host.sync',
          details: {
            itemId: item.id,
            links: state.links.filter((link) => link.networkId === member.networkId).length,
            openings: state.openings.length,
            rotatedKeys: Object.keys(secrets.psks).length,
          },
          actorUserId: options.actorUserId ?? null,
          asAdmin: !!options.asAdmin,
        }),
      ),
    );
    const finish = async (status: 'applied' | 'failed' | 'rolled_back', nmChangeId: string | null, error?: string) => {
      for (const change of changes) {
        await this.changesRepository.transitionStatus(change.id, ['pending'], status, {
          nmChangeId,
          ...(error ? { error } : {}),
        });
      }
    };

    try {
      const result = await this.networkManager.applyOwnedChange(
        target,
        { module: INTERCONNECT_NM_OWNER_MODULE, ref: 'host' },
        {
          kind: 'interconnect.host.sync',
          details: { links: state.links.length, networks: state.policy.length },
          addRules: ownedPlan.addRules,
          removeRuleRefs: ownedPlan.removeRuleRefs,
          addEntries: ownedPlan.addEntries,
          removeEntryRefs: ownedPlan.removeEntryRefs,
          files,
          apply: INTERCONNECT_APPLY_COMMAND,
          rollback: INTERCONNECT_APPLY_COMMAND,
          sensitive: hasSecrets,
          ...(options.actorUserId ? { actorUserId: options.actorUserId } : {}),
          ...(options.asAdmin ? { asAdmin: true } : {}),
        },
      );

      if (result.status !== 'applied') {
        await finish('rolled_back', result.changeId, 'The change was rolled back on the server');
        await this.markFailed(localMembers, ownerUserId, 'The change was rolled back on the server');

        return 'failed';
      }

      await finish('applied', result.changeId);
      await this.summariesRepository.upsert(item.id, item.subscriptionId, {
        // Without memberships the host is clean: nothing left to keep in sync.
        appliedHash: localMembers.length > 0 ? hash : null,
        lastReconciledAt: new Date(),
        error: null,
      });
      await this.confirmSecrets(secrets, desired.links, localMembers);
      await this.markActive(localMembers, ownerUserId);

      return 'applied';
    } catch (error: unknown) {
      const message = errorMessage(error);
      const busy = error instanceof ConflictException && /in progress|waiting for its rollback/i.test(message);

      await finish('failed', null, message);

      if (busy) {
        await this.markSync(localMembers, 'pending', null);

        return 'busy';
      }

      await this.summariesRepository.upsert(item.id, item.subscriptionId, { error: message.slice(0, 300) });
      await this.markFailed(localMembers, ownerUserId, message);

      return 'failed';
    }
  }

  /**
   * Pre-shared keys this change relays (ends behind the link's key generation) and BGP passwords waiting for their
   * gateway. A key that is gone while the other end already has its generation starts a new generation for both ends.
   */
  private async transitSecrets(
    state: HostDesiredState,
    links: readonly InterconnectLinkEntity[],
    members: readonly InterconnectMemberEntity[],
    localMembers: readonly InterconnectMemberEntity[],
  ): Promise<{ psks: Record<string, string>; bgpPasswords: Record<string, string>; pskLinks: PskDelivery[] }> {
    const localIds = new Set(localMembers.map((member) => member.id));
    const kinds = new Map(members.map((member) => [member.id, member.kind]));
    const byId = new Map(links.map((link) => [link.id, link]));
    const psks: Record<string, string> = {};
    const pskLinks: PskDelivery[] = [];

    for (const hostLink of state.links.filter((entry) => entry.pskEnabled)) {
      const link = byId.get(hostLink.linkId);

      if (!link) continue;

      const side: 'a' | 'b' = localIds.has(link.memberAId) ? 'a' : 'b';
      const applied = side === 'a' ? link.pskAppliedA : link.pskAppliedB;
      const peerApplied = side === 'a' ? link.pskAppliedB : link.pskAppliedA;
      let generation = Math.max(1, link.pskGeneration);

      if (applied >= generation) continue;

      const peerExternal = kinds.get(hostLink.peerMemberId) === 'external';
      let key = this.secrets.psk(link.id, generation, false);

      if (!key && peerExternal) {
        state.warnings.push(interconnectWarning('INTERCONNECT_PSK_LOST', { linkId: link.id }));
        continue;
      }

      if (!key && peerApplied >= generation) {
        generation = await this.linksRepository.bumpPskGeneration(link.id);
      }

      key = key ?? this.secrets.psk(link.id, generation, true);

      if (!key) continue;

      psks[hostLink.interfaceName] = key;
      pskLinks.push({ linkId: link.id, side, generation, peerExternal });
    }

    const bgpPasswords: Record<string, string> = {};

    for (const neighbor of state.frr?.bgpNeighbors ?? []) {
      const password = neighbor.passwordSet ? this.secrets.bgpPassword(neighbor.id) : null;

      if (password) bgpPasswords[neighbor.id] = password;
    }

    return { psks, bgpPasswords, pskLinks };
  }

  /** After a confirmed change: record applied key generations, wake the other ends, drop delivered secrets. */
  private async confirmSecrets(
    secrets: { bgpPasswords: Record<string, string>; pskLinks: PskDelivery[] },
    links: readonly InterconnectLinkEntity[],
    localMembers: readonly InterconnectMemberEntity[],
  ): Promise<void> {
    const peerItems = new Set<string>();
    const localIds = new Set(localMembers.map((member) => member.id));

    for (const delivery of secrets.pskLinks) {
      await this.linksRepository.markPskApplied(delivery.linkId, delivery.side, delivery.generation);

      const link = links.find((entry) => entry.id === delivery.linkId);
      const peerApplied = delivery.side === 'a' ? link?.pskAppliedB : link?.pskAppliedA;

      if (delivery.peerExternal || (peerApplied ?? 0) >= delivery.generation) {
        this.secrets.dropPsk(delivery.linkId);
      } else if (link) {
        const peerId = localIds.has(link.memberAId) ? link.memberBId : link.memberAId;
        const peer = await this.membersRepository.findById(peerId);

        if (peer?.itemId) peerItems.add(peer.itemId);
      }
    }

    for (const peerId of Object.keys(secrets.bgpPasswords)) this.secrets.dropBgpPassword(peerId);

    this.trigger(peerItems);
  }

  // ---- tooling ----

  private async startToolingInstall(
    item: SubscriptionItemEntity,
    members: readonly InterconnectMemberEntity[],
    ownerUserId: string,
  ): Promise<InterconnectReconcileOutcome> {
    if (this.host.toolingFailure(item.id) && !this.host.isToolingBusy(item.id)) {
      await this.setStatuses(members, ['waiting', 'joining'], 'failed', {
        error: 'The Interconnect tooling could not be installed',
        syncStatus: 'failed',
      });

      return 'failed';
    }

    await this.setStatuses(members, ['waiting', 'failed', 'unreachable'], 'joining', { error: null });
    this.ensureTooling(item, ownerUserId);

    return 'joining';
  }

  /** Starts the tooling install in the background (no-op while one runs); the server is reconciled afterwards. */
  ensureTooling(item: SubscriptionItemEntity, ownerUserId: string): boolean {
    return this.host.startTooling(item, 'install', {
      onDone: async (result) => {
        await this.summariesRepository.upsert(item.id, item.subscriptionId, {
          toolingInstalled: true,
          publicKey: result?.publicKey ?? null,
          wireguardAvailable: result?.wireguardAvailable ?? true,
          error: null,
          // A (re)installed apply program re-applies the bundle once (an update may change how it is applied).
          appliedHash: null,
        });
        await this.updatePublicKey(item.id, result?.publicKey ?? null);
        this.notifyWireguard(item, result?.wireguardAvailable ?? true);
        this.trigger([item.id], 0);
      },
      onFailure: async (error) => {
        const members = await this.membersRepository.findByItemId(item.id);

        await this.summariesRepository.upsert(item.id, item.subscriptionId, {
          error: 'The Interconnect tooling could not be installed',
        });
        await this.markFailed(members, ownerUserId, errorMessage(error));
      },
    });
  }

  /** The host's public key changed (install, reinstall): members and the peers' configuration follow. */
  async updatePublicKey(itemId: string, publicKey: string | null): Promise<void> {
    if (!publicKey) return;

    const members = (await this.membersRepository.findByItemId(itemId)).filter(
      (member) => member.publicKey !== publicKey,
    );

    for (const member of members) {
      await this.membersRepository.updateState(member.id, { publicKey });
    }

    if (members.length > 0) {
      this.trigger(await this.itemIdsOfNetworks([...new Set(members.map((member) => member.networkId))]));
    }
  }

  notifyWireguard(item: SubscriptionItemEntity, available: boolean): void {
    const notify = this.notificationSink?.forModule(INTERCONNECT_MODULE_KEY, {
      subscriptionId: item.subscriptionId,
      itemId: item.id,
    });

    if (!notify) return;

    if (available) {
      notify.resolve?.({
        code: INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
        recovery: INTERCONNECT_RECOVERY_WIREGUARD_AVAILABLE,
      });
    } else {
      notify({
        code: INTERCONNECT_NOTICE_WIREGUARD_UNAVAILABLE,
        severity: 'warning',
        defaultMessage: {
          en: 'WireGuard is not available on this server (kernel module). WireGuard links stay down; use GRE or VXLAN.',
          de: 'WireGuard ist auf diesem Server nicht verfügbar (Kernelmodul). WireGuard-Verbindungen bleiben inaktiv; nutzen Sie GRE oder VXLAN.',
        },
      });
    }
  }

  // ---- helpers ----

  private async refreshHostSummary(
    item: SubscriptionItemEntity,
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

  private async setStatuses(
    members: readonly InterconnectMemberEntity[],
    from: readonly InterconnectMemberStatus[],
    status: InterconnectMemberStatus,
    extra: { error?: string | null; syncStatus?: 'in_sync' | 'pending' | 'failed' },
  ): Promise<void> {
    for (const member of members) {
      await this.membersRepository.transitionStatus(member.id, from, status, extra);
    }
  }

  private async markSync(
    members: readonly InterconnectMemberEntity[],
    syncStatus: 'pending' | 'failed',
    error: string | null,
  ): Promise<void> {
    for (const member of members) {
      await this.membersRepository.updateState(member.id, { syncStatus, ...(error !== null ? { error } : {}) });
    }
  }

  private async markActive(members: readonly InterconnectMemberEntity[], ownerUserId: string): Promise<void> {
    const now = new Date();

    for (const member of members) {
      const joined = await this.membersRepository.transitionStatus(member.id, JOINABLE, 'active', {
        error: null,
        syncStatus: 'in_sync',
      });

      await this.membersRepository.updateState(member.id, { syncStatus: 'in_sync', error: null, lastSyncedAt: now });

      if (joined && member.status !== 'unreachable') {
        this.events.memberJoined(ownerUserId, {
          networkId: member.networkId,
          memberId: member.id,
          kind: 'server',
          subscriptionId: member.subscriptionId,
          itemId: member.itemId,
        });
      }

      if (joined) {
        this.notificationSink
          ?.forModule(INTERCONNECT_MODULE_KEY, {
            subscriptionId: member.subscriptionId ?? undefined,
            itemId: member.itemId ?? undefined,
          })
          .resolve?.({ code: INTERCONNECT_NOTICE_JOIN_FAILED, recovery: INTERCONNECT_RECOVERY_JOINED });
      }
    }
  }

  private async markFailed(
    members: readonly InterconnectMemberEntity[],
    ownerUserId: string,
    error: string,
  ): Promise<void> {
    const message = error.slice(0, 300);

    for (const member of members) {
      const failed = await this.membersRepository.transitionStatus(member.id, ['waiting', 'joining'], 'failed', {
        error: message,
        syncStatus: 'failed',
      });

      if (!failed) await this.membersRepository.updateState(member.id, { syncStatus: 'failed', error: message });

      if (failed) {
        this.events.memberFailed(ownerUserId, {
          networkId: member.networkId,
          memberId: member.id,
          kind: 'server',
          subscriptionId: member.subscriptionId,
          itemId: member.itemId,
          errorMessage: 'The server could not join the network',
        });
        this.notificationSink?.forModule(INTERCONNECT_MODULE_KEY, {
          subscriptionId: member.subscriptionId ?? undefined,
          itemId: member.itemId ?? undefined,
        })({
          code: INTERCONNECT_NOTICE_JOIN_FAILED,
          severity: 'danger',
          params: { networkId: member.networkId, memberId: member.id },
          defaultMessage: {
            en: 'The server could not join its Interconnect network.',
            de: 'Der Server konnte seinem Interconnect-Netzwerk nicht beitreten.',
          },
        });
      }
    }
  }
}

interface PskDelivery {
  linkId: string;
  side: 'a' | 'b';
  generation: number;
  peerExternal: boolean;
}

export interface DesiredHost {
  /** Subnets the server's own members announce. */
  ownSubnets: InterconnectSubnetEntity[];
  state: HostDesiredState;
  links: InterconnectLinkEntity[];
  members: InterconnectMemberEntity[];
  /** A dynamic network needs FRR, which is not installed yet. */
  needsFrr: boolean;
}

// ---- owned Network Manager rows ----

export interface OwnedRowsPlan {
  addRules: NetworkOwnedRuleInput[];
  removeRuleRefs: string[];
  addEntries: NetworkOwnedEntryInput[];
  removeEntryRefs: string[];
  /** Stable keys of the desired rows (part of the host bundle hash). */
  desiredKeys: string[];
  empty: boolean;
}

/** Owned opening as Network Manager rule input (module scope: forward chain, `dic-*` wildcards). */
export function ownedRuleInput(rule: InterconnectOwnedRule): NetworkOwnedRuleInput {
  return {
    ref: rule.ref,
    action: rule.action,
    protocol: rule.protocol,
    ...(rule.portFrom !== null
      ? {
          port:
            rule.portTo !== null && rule.portTo !== rule.portFrom
              ? `${rule.portFrom}-${rule.portTo}`
              : String(rule.portFrom),
        }
      : {}),
    source: rule.source,
    family: rule.family,
    chain: rule.chain,
    inInterface: rule.inInterface,
    outInterface: rule.outInterface,
    comment: rule.comment,
  };
}

/**
 * Diff of the desired openings / forwarding entries against the rows Interconnect owns: per reference, unchanged rows
 * stay, changed references are replaced as a whole.
 */
export function planOwnedRows(
  state: Pick<HostDesiredState, 'openings' | 'entries'>,
  owned: {
    rules: { ref: string | null; spec: NetworkFirewallRuleSpec }[];
    entries: { ref: string | null; kind: string; spec: Record<string, unknown> }[];
  },
): OwnedRowsPlan {
  const desiredRules = state.openings.map((rule) => {
    const input = ownedRuleInput(rule);
    const spec = normalizeFirewallRule(input, { scope: 'module' });

    if (isValidationError(spec)) throw new Error(`Invalid opening: ${spec.error}`);

    return { ref: rule.ref, input, spec: spec.value };
  });
  const desiredEntries: NetworkOwnedEntryInput[] = state.entries.map((entry) => ({
    ref: entry.ref,
    kind: entry.kind,
    spec: { family: entry.family },
  }));
  const addRules: NetworkOwnedRuleInput[] = [];
  const removeRuleRefs: string[] = [];
  const ruleRefs = new Set([...desiredRules.map((rule) => rule.ref), ...owned.rules.map((row) => row.ref ?? '')]);

  for (const ref of ruleRefs) {
    const wanted = desiredRules.filter((rule) => rule.ref === ref);
    const present = owned.rules.filter((row) => (row.ref ?? '') === ref);
    const same =
      wanted.length === present.length &&
      wanted.every((rule) => present.some((row) => sameRule(row.spec, rule.spec))) &&
      present.every((row) => wanted.some((rule) => sameRule(row.spec, rule.spec)));

    if (same) continue;

    if (present.length > 0 && ref) removeRuleRefs.push(ref);

    addRules.push(...wanted.map((rule) => rule.input));
  }

  const addEntries: NetworkOwnedEntryInput[] = [];
  const removeEntryRefs: string[] = [];
  const entryKey = (entry: { kind: string; spec: Record<string, unknown> }) =>
    `${entry.kind} ${JSON.stringify(entry.spec)}`;
  const entryRefs = new Set([
    ...desiredEntries.map((entry) => entry.ref ?? ''),
    ...owned.entries.map((row) => row.ref ?? ''),
  ]);

  for (const ref of entryRefs) {
    const wanted = desiredEntries
      .filter((entry) => (entry.ref ?? '') === ref)
      .map(entryKey)
      .sort();
    const present = owned.entries
      .filter((row) => (row.ref ?? '') === ref)
      .map(entryKey)
      .sort();

    if (JSON.stringify(wanted) === JSON.stringify(present)) continue;

    if (present.length > 0 && ref) removeEntryRefs.push(ref);

    addEntries.push(...desiredEntries.filter((entry) => (entry.ref ?? '') === ref));
  }

  return {
    addRules,
    removeRuleRefs,
    addEntries,
    removeEntryRefs,
    desiredKeys: [
      ...desiredRules.map((rule) => `${rule.ref} ${JSON.stringify({ ...rule.spec, comment: '' })}`),
      ...desiredEntries.map((entry) => `${entry.ref} ${entryKey(entry)}`),
    ].sort(),
    empty:
      addRules.length === 0 && removeRuleRefs.length === 0 && addEntries.length === 0 && removeEntryRefs.length === 0,
  };
}

/** SHA-256 of the host bundle without secrets (files and owned rows): unchanged = no host change. */
export function hostBundleHash(state: HostDesiredState, ownedKeys: readonly string[]): string {
  const files = buildInterconnectChangeFiles(state).map((file) => [file.path, file.content]);

  return createHash('sha256')
    .update(JSON.stringify({ files, owned: ownedKeys }))
    .digest('hex');
}

function snapshotIp(snapshot: Record<string, unknown> | null | undefined, family: 4 | 6): string | null {
  const value = snapshot?.['publicIp'];

  if (typeof value !== 'string') return null;

  const range = cidrRange(value.trim());

  return range && range.family === (family === 4 ? 'ipv4' : 'ipv6') ? value.trim() : null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ConflictException) {
    const response = error.getResponse();

    if (typeof response === 'object' && response && 'message' in response) {
      return String((response as { message: unknown }).message);
    }
  }

  return error instanceof Error ? error.message : String(error);
}
