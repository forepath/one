import { Injectable } from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionStatus, type SubscriptionEntity } from '../../../entities/subscription.entity';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import type { NodeExecResult } from '../../../services/node-execution.service';
import { resolveItemProvider } from '../../../utils/provider-selection.utils';
import { serviceKindOf } from '../../../utils/service-kind.utils';
import { serviceDefaultName } from '../../../utils/service-name.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import { CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';
import { SWARM_INTERCONNECT_MODULE_KEY } from '../constants/container-swarm.constants';
import type { SwarmServerOptionDto } from '../dto/container-swarm.dto';
import { SWARM_PROBE_SCRIPT } from '../utils/container-swarm-scripts.utils';
import { parseSwarmProbe, type SwarmProbe } from '../utils/container-swarm-state.utils';

import { ContainerManagerService } from './container-manager.service';

/** What a swarm needs to know about one server. */
export interface SwarmServer {
  item: SubscriptionItemEntity;
  subscription: SubscriptionEntity;
  name: string | null;
  missing: SwarmServerOptionDto['missing'];
  /** The service was cancelled. */
  ending: boolean;
  endsAt: Date | null;
}

const ENDING_STATUSES = new Set([
  SubscriptionStatus.PENDING_CANCEL,
  SubscriptionStatus.PENDING_INSTANT_CANCEL,
  SubscriptionStatus.PENDING_WITHDRAWAL,
]);
const CONNECT_TIMEOUT_MS = 30_000;

/** Servers behind the nodes of a swarm: what is missing on them, and commands on their hosts. */
@Injectable()
export class ContainerSwarmServersService {
  constructor(
    private readonly items: SubscriptionItemsRepository,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly addons: SubscriptionAddonsRepository,
    private readonly containerManager: ContainerManagerService,
  ) {}

  /** Null: no live service of that id. `ended`: also while the service is being taken down. */
  async find(subscriptionId: string, itemId: string, options: { ended?: boolean } = {}): Promise<SwarmServer | null> {
    const [subscription, item] = await Promise.all([
      this.subscriptions.findById(subscriptionId),
      this.items.findByIdAndSubscriptionId(itemId, subscriptionId),
    ]);

    if (!subscription || !item || !isServer(item)) return null;

    return options.ended || isLiveAccessibleSubscriptionStatus(subscription.status)
      ? await this.describe(item, subscription)
      : null;
  }

  async findAll(nodes: ReadonlyArray<{ subscriptionId: string; itemId: string }>): Promise<Map<string, SwarmServer>> {
    const found = await Promise.all(nodes.map((node) => this.find(node.subscriptionId, node.itemId)));

    return new Map(found.filter((server): server is SwarmServer => !!server).map((server) => [server.item.id, server]));
  }

  /** Servers of a customer, by name. */
  async findByUser(userId: string): Promise<SwarmServer[]> {
    const ids = await this.items.findServiceIdsOfUser(userId);
    const items = new Map((await this.items.findServicesByIds(userId, ids)).map((item) => [item.id, item]));
    const servers = await Promise.all(
      ids.map(async (id) => {
        const item = items.get(id);

        return item?.subscription && isServer(item) ? await this.describe(item, item.subscription) : null;
      }),
    );

    return servers.filter((server): server is SwarmServer => !!server);
  }

  /** Those of the services that ended and whose servers were deleted at the provider: nothing is left of them. */
  async findDeleted(userId: string, itemIds: string[]): Promise<Set<string>> {
    const items = await this.items.findServicesByIds(userId, [...new Set(itemIds)]);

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
    return await this.containerManager.runOnHost(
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
    this.containerManager.serverIsBack(itemId);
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

  private async describe(item: SubscriptionItemEntity, subscription: SubscriptionEntity): Promise<SwarmServer> {
    const active = new Set(
      (await this.addons.findActiveBySubscriptionId(subscription.id))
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

/** As SSH reports it. */
export const UNREACHABLE_EXIT_CODE = 255;

/** Runs a script; an unreachable server is a failed command. */
export async function runOnServer(
  servers: ContainerSwarmServersService,
  server: SwarmServer,
  script: string,
  options: Parameters<ContainerSwarmServersService['run']>[2] = {},
): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'>> {
  try {
    return await servers.run(server, script, options);
  } catch {
    return { code: UNREACHABLE_EXIT_CODE, stdout: '', stderr: 'The server could not be reached' };
  }
}

/** Domains and other service kinds cannot be nodes. */
function isServer(item: SubscriptionItemEntity): boolean {
  return serviceKindOf(item.serviceType) === 'server';
}
