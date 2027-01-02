import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import {
  isLiveAccessibleSubscriptionStatus,
  type NodeExecResult,
  ProvisioningStatus,
  resolveItemProvider,
  serviceDefaultName,
  serviceKindOf,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  type SubscriptionRecord,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SubscriptionStatus,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { SWARM_INTERCONNECT_MODULE_KEY } from '../../constants/container-swarm.constants';
import { SWARM_PROBE_SCRIPT } from '../../constants/swarm-scripts.constants';
import type { SwarmProbe } from '../../types/swarm-state.types';
import type { SwarmServer } from '../../types/swarms.types';
import { parseSwarmProbe } from '../../utils/swarms/swarm-probe.utils';
import { ContainerHostService } from '../hosts/container-host.service';

const ENDING_STATUSES = new Set([
  SubscriptionStatus.PENDING_CANCEL,
  SubscriptionStatus.PENDING_INSTANT_CANCEL,
  SubscriptionStatus.PENDING_WITHDRAWAL,
]);
const CONNECT_TIMEOUT_MS = 30_000;

/** Domains and other service kinds cannot be nodes. */
function isServer(item: ServiceRecord): boolean {
  return serviceKindOf(item.serviceType) === 'server';
}

/** Servers behind the nodes of a swarm: what is missing on them, and commands on their hosts. */
@Injectable()
export class ContainerSwarmServersService {
  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    private readonly host: ContainerHostService,
  ) {}

  /** Null: no live service of that id. `ended`: also while the service is being taken down. */
  async find(subscriptionId: string, itemId: string, options: { ended?: boolean } = {}): Promise<SwarmServer | null> {
    const [subscription, item] = await Promise.all([
      this.subscriptions.findById(subscriptionId),
      this.services.findByIdAndSubscriptionId(itemId, subscriptionId),
    ]);

    if (!subscription || !item || !isServer(item)) return null;

    return options.ended || isLiveAccessibleSubscriptionStatus(subscription.status)
      ? await this.describe(item, subscription)
      : null;
  }

  async mapByItemId(
    nodes: ReadonlyArray<{ subscriptionId: string; itemId: string }>,
  ): Promise<Map<string, SwarmServer>> {
    const found = await Promise.all(nodes.map((node) => this.find(node.subscriptionId, node.itemId)));

    return new Map(found.filter((server): server is SwarmServer => !!server).map((server) => [server.item.id, server]));
  }

  /** Servers of a customer, by name. */
  async listByUser(userId: string): Promise<SwarmServer[]> {
    const ids = await this.services.findServiceIdsOfUser(userId);
    const items = new Map((await this.services.findServicesByIds(userId, ids)).map((item) => [item.id, item]));
    const servers = await Promise.all(
      ids.map(async (id) => {
        const item = items.get(id);

        return item?.subscription && isServer(item) ? await this.describe(item, item.subscription) : null;
      }),
    );

    return servers.filter((server): server is SwarmServer => !!server);
  }

  /** Those of the services that ended and whose servers were deleted at the provider: nothing is left of them. */
  async listDeleted(userId: string, itemIds: string[]): Promise<Set<string>> {
    const items = await this.services.findServicesByIds(userId, [...new Set(itemIds)]);

    return new Set(
      items
        .filter(
          (item) =>
            item.subscription?.status === SubscriptionStatus.CANCELED &&
            !!resolveItemProvider(item) &&
            !item.providerReference?.trim() &&
            !item.leftInCustomerCloudAt,
        )
        .map(({ id }) => id),
    );
  }

  async run(
    server: SwarmServer,
    script: string,
    options: { timeoutMs?: number; input?: string; sensitive?: boolean } = {},
  ): Promise<NodeExecResult> {
    return await this.host.runOnHost(
      server.item,
      script,
      options.timeoutMs ?? 60_000,
      CONNECT_TIMEOUT_MS,
      options.input,
      options.sensitive ? { sensitive: true } : {},
    );
  }

  /** The swarm sees it again. */
  isBack(itemId: string): void {
    this.host.serverIsBack(itemId);
  }

  /** `docker_missing` while Docker is not installed or not running yet, null when the server cannot be reached. */
  async probe(server: SwarmServer): Promise<SwarmProbe | 'docker_missing' | null> {
    try {
      const result = await this.run(server, SWARM_PROBE_SCRIPT);

      if (result.code === 127 || result.code === 4) return 'docker_missing';

      return result.stdout?.includes('@@info') ? parseSwarmProbe(result.stdout) : null;
    } catch {
      return null;
    }
  }

  private async describe(item: ServiceRecord, subscription: SubscriptionRecord): Promise<SwarmServer> {
    const active = new Set(
      (await this.subscriptionAddons.findActiveBySubscriptionId(subscription.id))
        .filter((row) => row.status === 'active' && row.addon?.implementationType === 'module')
        .map((row) => row.addon?.moduleKey),
    );
    const missing: SwarmServer['missing'] = [];

    if (item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      missing.push('provisioning');
    }

    if (item.suspendedAt) missing.push('suspended');

    if (!active.has(CONTAINER_MANAGER_MODULE_KEY)) missing.push('containers_missing');

    if (!active.has(SWARM_INTERCONNECT_MODULE_KEY)) missing.push('interconnect_missing');

    const ending = ENDING_STATUSES.has(subscription.status);

    return {
      item,
      subscription,
      name: item.displayName?.trim() || serviceDefaultName(item, subscription.plan?.name) || item.hostname || null,
      missing,
      ending,
      endsAt: ending ? (subscription.cancelEffectiveAt ?? subscription.currentPeriodEnd ?? null) : null,
    };
  }
}
