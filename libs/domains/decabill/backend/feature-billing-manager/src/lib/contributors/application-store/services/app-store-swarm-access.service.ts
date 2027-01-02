import { CONTAINER_MANAGER_API, type ContainerManagerApi, type SwarmInfo } from '@decabill/container-manager-api';
import { isLiveAccessibleSubscriptionStatus } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, ConflictException, Injectable } from '@nestjs/common';

import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import {
  APP_STORE_DNS_MODULE_KEY,
  APP_STORE_ERROR_CODES,
  APP_STORE_MODULE_KEY,
  APP_STORE_NETWORK_MODULE_KEY,
  type AppStoreEntryProblem,
  type AppStoreSwarmBlocker,
} from '../constants/application-store.constants';
import type { AppStoreWebEntryEntity, WebEntryServer } from '../entities/app-store-web-entry.entity';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';

import { AppStoreAccessService, type AppStoreActor, type AppStoreServiceContext } from './app-store-access.service';
import type { SwarmScope } from './app-store-planner.service';

interface SwarmServer {
  item: SubscriptionItemEntity;
  /** The service is active and its server exists. */
  live: boolean;
  modules: ReadonlySet<string>;
}

export interface AppStoreSwarmContext {
  swarm: SwarmInfo;
  asAdmin: boolean;
  /** Why applications cannot be installed or changed; removing them is always possible. */
  blocker: AppStoreSwarmBlocker | null;
  /** Servers of the swarm and its entry servers, by service. */
  servers: ReadonlyMap<string, SwarmServer>;
  entry: AppStoreWebEntryEntity | null;
}

const BLOCKERS: Record<AppStoreSwarmBlocker, { code?: string; message: string }> = {
  store_missing: {
    code: APP_STORE_ERROR_CODES.swarmStoreMissing,
    message: 'No server of the swarm has the Application Store: add it to one of them to change applications',
  },
  suspended: { message: 'The servers of the swarm with the Application Store are suspended' },
  dissolving: { message: 'The swarm is being dissolved' },
};

/**
 * Access checks of applications in swarms. The swarm belongs to the caller (admins: any), and at least one of its
 * servers has the active Application Store. Without it applications keep running, but nothing can be changed.
 */
@Injectable()
export class AppStoreSwarmAccessService {
  constructor(
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly access: AppStoreAccessService,
    private readonly items: SubscriptionItemsRepository,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly entries: AppStoreWebEntriesRepository,
  ) {}

  /** The swarm of the caller, or 404. */
  async context(swarmId: string, actor: AppStoreActor): Promise<AppStoreSwarmContext> {
    const [context] = await this.describe(
      [await this.containers.swarms.getSwarm(swarmId, actor)],
      actor.asAdmin === true,
    );

    return context as AppStoreSwarmContext;
  }

  /** For work in the background; null: the swarm does not exist any more. */
  async find(swarmId: string): Promise<AppStoreSwarmContext | null> {
    return (await this.describe(await this.containers.swarms.listByIds([swarmId]), true))[0] ?? null;
  }

  async listByUser(userId: string): Promise<AppStoreSwarmContext[]> {
    return await this.describe(await this.containers.swarms.listByUser(userId), false);
  }

  assertChangeable({ blocker }: AppStoreSwarmContext): void {
    if (blocker) throw new ConflictException({ statusCode: 409, error: 'Conflict', ...BLOCKERS[blocker] });
  }

  // ---- entry server ----

  /** The server was deleted or its service has ended: nothing can be cleaned up there. */
  async isGone({ itemId }: WebEntryServer): Promise<boolean> {
    const [item] = await this.items.findByIdsWithSubscription([itemId]);

    return !item || !isLive(item);
  }

  entryServer({ entry }: Pick<AppStoreSwarmContext, 'entry'>): WebEntryServer | null {
    return entry?.servers[0] ?? null;
  }

  /** Why the server cannot take the web addresses of the swarm; null: it can. */
  entryProblem(context: AppStoreSwarmContext, { itemId }: WebEntryServer): AppStoreEntryProblem | null {
    const server = context.servers.get(itemId);
    const node = context.swarm.nodes.find((entry) => entry.itemId === itemId);

    if (!server?.live) return 'server_gone';

    if (!node) return 'left_swarm';

    if (!server.modules.has(APP_STORE_MODULE_KEY)) return 'store_missing';

    if (server.item.suspendedAt) return 'suspended';

    // Docker starts nothing on a drained server, the gateway neither.
    if (node.availability === 'drain') return 'drained';

    // No visitor gets through, whatever was there before.
    if (node.state === 'unreachable') return 'unreachable';

    return this.access.publicIpv4(server.item) ? null : 'no_address';
  }

  /**
   * The entry server as a service of the store: host name, address, DNS add-on. Also when it has a problem at the
   * moment; null without one, or when it is gone for good.
   */
  async entryService(
    context: AppStoreSwarmContext,
    server = this.entryServer(context),
  ): Promise<AppStoreServiceContext | null> {
    const known = server ? context.servers.get(server.itemId) : undefined;

    if (!server || !known?.live || !known.modules.has(APP_STORE_MODULE_KEY)) return null;

    return await this.access.assertService(server.subscriptionId, server.itemId, { asAdmin: true });
  }

  /** What the planner has to know about the swarm. */
  async scope(context: AppStoreSwarmContext): Promise<SwarmScope> {
    return {
      swarmId: context.swarm.id,
      sharedNetwork: context.swarm.sharedNetwork,
      modules: this.modules(context),
      installations: await this.installations.findBySwarm(context.swarm.id),
    };
  }

  /** Add-ons that count: DNS of the entry server, the others on every server, because an application can run on any. */
  modules(context: AppStoreSwarmContext): SwarmScope['modules'] {
    const entry = this.entryServer(context);
    const everywhere = (module: string) =>
      context.swarm.nodes.length > 0 &&
      context.swarm.nodes.every(({ itemId }) => context.servers.get(itemId)?.modules.has(module));

    return {
      dnsManager: !!entry && !!context.servers.get(entry.itemId)?.modules.has(APP_STORE_DNS_MODULE_KEY),
      networkManager: everywhere(APP_STORE_NETWORK_MODULE_KEY),
      interconnect: everywhere('interconnect'),
    };
  }

  private async describe(swarms: readonly SwarmInfo[], asAdmin: boolean): Promise<AppStoreSwarmContext[]> {
    if (swarms.length === 0) return [];

    const entries = new Map((await this.entries.findBySwarmIds(swarms.map(({ id }) => id))).map((e) => [e.swarmId, e]));
    const items = await this.items.findByIdsWithSubscription([
      ...swarms.flatMap(({ nodes }) => nodes.map(({ itemId }) => itemId)),
      ...[...entries.values()].flatMap(({ servers }) => servers.map(({ itemId }) => itemId)),
    ]);
    const modules = new Map<string, Set<string>>();

    for (const id of new Set(items.map(({ subscriptionId }) => subscriptionId))) {
      modules.set(id, await this.access.activeModules(id));
    }

    const servers = new Map<string, SwarmServer>(
      items.map((item) => [
        item.id,
        {
          item,
          live: isLive(item),
          modules: modules.get(item.subscriptionId) ?? new Set(),
        },
      ]),
    );

    return swarms.map((swarm) => ({
      swarm,
      asAdmin,
      blocker: blockerOf(swarm, servers, asAdmin),
      servers,
      entry: entries.get(swarm.id) ?? null,
    }));
  }
}

function isLive(item: SubscriptionItemEntity): boolean {
  return (
    item.provisioningStatus === ProvisioningStatus.ACTIVE &&
    !!item.providerReference?.trim() &&
    !!item.subscription &&
    isLiveAccessibleSubscriptionStatus(item.subscription.status)
  );
}

function blockerOf(
  swarm: SwarmInfo,
  servers: ReadonlyMap<string, SwarmServer>,
  asAdmin: boolean,
): AppStoreSwarmBlocker | null {
  if (swarm.state === 'dissolving') return 'dissolving';

  // A planned swarm may hold servers that are still being set up: their add-on counts.
  const stores = swarm.nodes.flatMap(({ itemId }) => {
    const server = servers.get(itemId);

    return server?.item.subscription &&
      isLiveAccessibleSubscriptionStatus(server.item.subscription.status) &&
      server.modules.has(APP_STORE_MODULE_KEY)
      ? [server]
      : [];
  });

  if (stores.length === 0) return 'store_missing';

  return !asAdmin && stores.every(({ item }) => item.suspendedAt) ? 'suspended' : null;
}
