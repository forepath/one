import { CONTAINER_MANAGER_MODULE_KEY, SWARM_DEFAULT_NETWORK, type SwarmActor } from '@decabill/container-manager-api';
import {
  ADDON_MODULES,
  ADDON_OFFERS,
  type AddonModulesApi,
  type AddonOffersApi,
  type PortClaim,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { SWARM_INTERCONNECT_MODULE_KEY, SWARM_PORTS } from '../../constants/container-swarm.constants';
import type { ContainerManagerOwnerDto } from '../../dto/container-manager.dto';
import type {
  ServiceSwarmDto,
  SwarmChangeDto,
  SwarmDetailDto,
  SwarmDto,
  SwarmListDto,
  SwarmListQueryDto,
  SwarmOptionsDto,
  SwarmStackDto,
} from '../../dto/container-swarm.dto';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmChangesRepository } from '../../repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import { toNodeDto } from '../../utils/swarms/swarm-dtos.utils';
import { recommendedManagers, swarmWarnings } from '../../utils/swarms/swarm-managers.utils';
import { requireUser } from '../../utils/swarms/swarm-requests.utils';
import { ContainerSwarmVolumeQueriesService } from '../volumes/container-swarm-volume-queries.service';

import { ContainerSwarmAccessService } from './container-swarm-access.service';
import { ContainerSwarmNetworksService } from './container-swarm-networks.service';
import { ContainerSwarmServersService } from './container-swarm-servers.service';

const HISTORY_LIMIT = 200;

/** Swarms as people see them. */
@Injectable()
export class ContainerSwarmQueriesService {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly changes: ContainerSwarmChangesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly networks: ContainerSwarmNetworksService,
    @Inject(ADDON_OFFERS) private readonly offers: AddonOffersApi,
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
  ) {}

  async list(query: SwarmListQueryDto, actor: SwarmActor): Promise<SwarmListDto> {
    const { rows, total } = await this.swarms.listPage({
      userId: actor.asAdmin ? query.userId : requireUser(actor),
      search: query.search,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
    });

    return { items: await this.toDtos(rows, actor), total };
  }

  async get(id: string, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.swarmAccess.access(id, actor);
    const nodes = await this.nodes.listBySwarmIds([id]);
    const servers = await this.servers.mapByItemId(nodes);
    const [[dto], stacks, waiting] = await Promise.all([
      this.toDtos([swarm], actor),
      this.stacks.listBySwarmId(id),
      this.volumeQueries.waitingStacks(id),
    ]);

    return {
      ...(dto as SwarmDto),
      nodes: nodes.map((node) => toNodeDto(node, servers.get(node.itemId))),
      stacks: stacks.map((stack) => this.toStackDto(stack, waiting)),
      addressPool: swarm.addressPool,
      mtu: swarm.mtu,
      sharedNetwork: SWARM_DEFAULT_NETWORK,
      recommendedManagers: recommendedManagers(nodes.filter((node) => node.state !== 'leaving').length),
    };
  }

  /** Networks and servers a swarm of the customer can use. */
  async options(userId: string): Promise<SwarmOptionsDto> {
    const [networks, servers, canAddMembers] = await Promise.all([
      this.networks.listNetworks(userId),
      this.servers.listByUser(userId),
      this.networks.canAddMembers(userId),
    ]);
    const [nodes, members] = await Promise.all([
      this.nodes.listByItemIds(servers.map((server) => server.item.id)),
      this.networks.listMembers(networks.map((network) => network.id)),
    ]);
    const taken = new Map(nodes.map((node) => [node.itemId, node.swarmId]));

    return {
      networks: networks.map(({ id, name, ipv4Cidr }) => ({ id, name, ipv4Cidr })),
      servers: servers.map((server) => ({
        subscriptionId: server.subscription.id,
        itemId: server.item.id,
        subscriptionNumber: server.subscription.number ?? null,
        name: server.name,
        hostname: server.item.hostname?.trim() || null,
        swarmId: taken.get(server.item.id) ?? null,
        networkIds: members.filter((member) => member.itemId === server.item.id).map((member) => member.networkId),
        missing: server.missing,
      })),
      canAddMembers,
    };
  }

  async history(id: string, actor: SwarmActor): Promise<SwarmChangeDto[]> {
    await this.swarmAccess.access(id, actor);

    return (await this.changes.listRecent(id, HISTORY_LIMIT)).map((change) => ({
      id: change.id,
      kind: change.kind,
      status: change.status,
      details: change.details,
      error: change.error,
      actorUserId: change.actorUserId,
      asAdmin: change.asAdmin,
      createdAt: change.createdAt.toISOString(),
    }));
  }

  /** Swarm group of the Containers tab. */
  async forService(subscriptionId: string, itemId: string, actor: SwarmActor): Promise<ServiceSwarmDto> {
    const server = await this.servers.find(subscriptionId, itemId);

    if (!server || (!actor.asAdmin && server.subscription.userId !== requireUser(actor))) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    const [node] = await this.nodes.listByItemIds([itemId]);
    const available = !server.missing.includes('interconnect_missing');
    const owner = actor.asAdmin ? { userId: server.subscription.userId } : {};

    if (node) {
      const [dto] = await this.toDtos(await this.swarms.listByIds([node.swarmId]), actor);

      return { ...owner, swarm: dto ?? null, node: toNodeDto(node, server), available, joinable: [] };
    }

    const joinable = (await this.swarms.listByUserId(server.subscription.userId)).filter(
      (swarm) => swarm.state !== 'dissolving',
    );
    const names = await this.networkNames(joinable);

    return {
      ...owner,
      swarm: null,
      node: null,
      available,
      joinable: joinable.map((swarm) => ({
        id: swarm.id,
        name: swarm.name,
        networkId: swarm.networkId,
        networkName: names.get(swarm.networkId) ?? null,
        state: swarm.state,
      })),
    };
  }

  /** Navigation: a swarm exists, or a plan or service has everything it needs. */
  async isVisible(userId?: string): Promise<boolean> {
    if (await this.swarms.exists(userId)) return true;

    const modules = [CONTAINER_MANAGER_MODULE_KEY, SWARM_INTERCONNECT_MODULE_KEY];
    const available = userId
      ? await this.offers.findAvailableModuleKeys(userId, modules)
      : await this.offers.findOfferedModuleKeys(modules);

    return available.length === modules.length;
  }

  /** Name of the swarm a service is (or is becoming) a node of. */
  async swarmOfService(ctx: { subscriptionId?: string; itemId?: string }): Promise<ContainerSwarmEntity | null> {
    const nodes = ctx.itemId
      ? await this.nodes.listByItemIds([ctx.itemId])
      : ctx.subscriptionId
        ? await this.nodes.listBySubscriptionId(ctx.subscriptionId)
        : [];
    const node = nodes.find((entry) => entry.dockerNodeId || entry.address);

    return node ? ((await this.swarms.listByIds([node.swarmId]))[0] ?? null) : null;
  }

  /** Ports a swarm uses on each of its servers: Docker's own and the published ones (routing mesh). */
  async portClaims(itemId: string): Promise<PortClaim[]> {
    const [node] = await this.nodes.listByItemIds([itemId]);
    const [swarm] = node ? await this.swarms.listByIds([node.swarmId]) : [];

    if (!swarm) return [];

    const label = `Swarm ${swarm.name}`;

    return [
      ...SWARM_PORTS.map((port) => ({ protocol: port.protocol, from: port.portFrom, to: port.portTo, label })),
      ...swarm.publishedPorts.map((port) => ({ protocol: port.protocol, from: port.port, to: port.port, label })),
    ];
  }

  /** `waiting`: a deployed stack with a volume that is not ready is shown as blocked, as another deploy would be. */
  toStackDto(stack: ContainerSwarmStackEntity, waiting: ReadonlyMap<string, string>): SwarmStackDto {
    const text = stack.state === 'deployed' ? waiting.get(stack.name) : undefined;

    return {
      id: stack.id,
      name: stack.name,
      state: text ? 'blocked' : stack.state,
      error: text ?? stack.error,
      stoppedServices: stack.stoppedServices ?? [],
      owner: this.ownerOf(stack),
      lastDeployedAt: stack.lastDeployedAt?.toISOString() ?? null,
      updatedAt: stack.updatedAt.toISOString(),
    };
  }

  ownerOf({ ownerModule }: Pick<ContainerSwarmStackEntity, 'ownerModule'>): ContainerManagerOwnerDto | null {
    return ownerModule
      ? { module: ownerModule, label: this.addonModules.get(ownerModule)?.displayName ?? ownerModule }
      : null;
  }

  private async networkNames(swarms: readonly ContainerSwarmEntity[]): Promise<Map<string, string>> {
    if (swarms.length === 0) return new Map();

    const networks = await this.networks.listNetworksByIds(swarms.map((swarm) => swarm.networkId));

    return new Map(networks.map((network) => [network.id, network.name]));
  }

  private async toDtos(swarms: ContainerSwarmEntity[], actor: SwarmActor): Promise<SwarmDto[]> {
    const ids = swarms.map((swarm) => swarm.id);
    const [names, nodes, stackCounts] = await Promise.all([
      this.networkNames(swarms),
      this.nodes.listBySwarmIds(ids),
      this.stacks.countBySwarmIds(ids),
    ]);
    // Only cancelled managers matter here.
    const managers = await this.servers.mapByItemId(nodes.filter((node) => node.role === 'manager'));

    return swarms.map((swarm) => {
      const own = nodes.filter((node) => node.swarmId === swarm.id);

      return {
        id: swarm.id,
        ...(actor.asAdmin ? { userId: swarm.userId } : {}),
        name: swarm.name,
        description: swarm.description,
        networkId: swarm.networkId,
        networkName: names.get(swarm.networkId) ?? null,
        state: swarm.state,
        error: swarm.error,
        nodeCount: own.length,
        readyCount: own.filter((node) => node.state === 'ready').length,
        managerCount: own.filter((node) => node.role === 'manager').length,
        stackCount: stackCounts.get(swarm.id) ?? 0,
        warnings: swarmWarnings(
          own.map((node) => ({ ...node, ending: managers.get(node.itemId)?.ending ?? false })),
          swarm.state,
        ),
        createdAt: swarm.createdAt.toISOString(),
        startedAt: swarm.startedAt?.toISOString() ?? null,
      };
    });
  }
}
