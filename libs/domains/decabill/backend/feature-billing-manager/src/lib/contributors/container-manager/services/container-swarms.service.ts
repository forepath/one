import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { AddonOfferingService } from '../../../services/addon-offering.service';
import { InterconnectModuleApi } from '../../interconnect/services/interconnect-module-api.service';
import type { HostPortClaim } from '../../network-manager/utils/network-manager-port-claims.utils';
import { CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';
import {
  isFormerManager,
  MAX_SWARM_NODES,
  MAX_SWARMS_PER_CUSTOMER,
  SWARM_DEFAULT_NETWORK,
  SWARM_IN_USE_CODE,
  SWARM_INTERCONNECT_MODULE_KEY,
  SWARM_LAST_MANAGER_CODE,
  SWARM_LIMIT_REACHED_CODE,
  SWARM_MAJORITY_CODE,
  SWARM_FORMER_MANAGER_CODE,
  SWARM_MANAGER_DOWN_CODE,
  SWARM_NAME_PATTERN,
  SWARM_PORTS,
  SWARM_RECOVERING_CODE,
  SWARM_RECOVERY_REFUSED_CODE,
  SWARM_SERVICE_TAKEN_CODE,
} from '../constants/container-swarm.constants';
import type { ContainerManagerOwnerDto } from '../dto/container-manager.dto';
import type {
  ServiceSwarmDto,
  SwarmChangeDto,
  SwarmCreateDto,
  SwarmDetailDto,
  SwarmDto,
  SwarmListDto,
  SwarmListQueryDto,
  SwarmNodeAssignDto,
  SwarmNodeDto,
  SwarmNodeUpdateDto,
  SwarmOptionsDto,
  SwarmRecoveryDto,
  SwarmRecoveryRequestDto,
  SwarmStackDto,
  SwarmUpdateDto,
} from '../dto/container-swarm.dto';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmChangesRepository } from '../repositories/container-swarm-changes.repository';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import { ContainerSwarmsRepository } from '../repositories/container-swarms.repository';
import { keepsMajority, recommendedManagers, swarmWarnings } from '../utils/container-swarm-state.utils';

import { ContainerSwarmEventsService, type SwarmActor } from './container-swarm-events.service';
import { ContainerSwarmReconcilerService } from './container-swarm-reconciler.service';
import { ContainerSwarmRecoveryService } from './container-swarm-recovery.service';
import { ContainerSwarmServersService, type SwarmServer } from './container-swarm-servers.service';
import { ContainerSwarmStorageService } from './container-swarm-storage.service';

const HISTORY_LIMIT = 200;
/** Seconds a request to recover a swarm waits for the pass that runs: it may be waiting for servers that are off. */
const RECOVERY_WAIT_S = 40;
const POSTGRES_UNIQUE_VIOLATION = '23505';

export interface SwarmLeaveOptions {
  /** Does not wait for servers that do not answer. */
  force?: boolean;
  /** Forced although it is a manager from before a recovery, which could go on as a second swarm. */
  formerManager?: boolean;
  /** Services with local data stop: known and wanted. */
  /** Stands for the volumes the customer was shown. */
  confirm?: string;
}

/**
 * Swarms of a customer: what they consist of. Everything is database first; the reconciler brings the servers there in
 * the background. The swarm pages and the Containers tab of a server use the same operations.
 */
@Injectable()
export class ContainerSwarmsService {
  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly changes: ContainerSwarmChangesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly interconnect: InterconnectModuleApi,
    private readonly reconciler: ContainerSwarmReconcilerService,
    private readonly events: ContainerSwarmEventsService,
    private readonly offering: AddonOfferingService,
    private readonly storage: ContainerSwarmStorageService,
    private readonly addonModules: AddonModuleRegistryService,
    private readonly recovery: ContainerSwarmRecoveryService,
  ) {}

  // ---- read ----

  async list(query: SwarmListQueryDto, actor: SwarmActor): Promise<SwarmListDto> {
    const { rows, total } = await this.swarms.findPage({
      userId: actor.asAdmin ? query.userId : requireUser(actor),
      search: query.search,
      limit: query.limit ?? 50,
      offset: query.offset ?? 0,
    });

    return { items: await this.toDtos(rows, actor), total };
  }

  async get(id: string, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.access(id, actor);
    const nodes = await this.nodes.findBySwarmIds([id]);
    const servers = await this.servers.findAll(nodes);
    const [[dto], stacks, waiting] = await Promise.all([
      this.toDtos([swarm], actor),
      this.stacks.findBySwarmId(id),
      this.storage.waitingStacks(id),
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
      this.interconnect.listNetworks(userId),
      this.servers.findByUser(userId),
      this.interconnect.canAddMembers(userId),
    ]);
    const [nodes, members] = await Promise.all([
      this.nodes.findByItemIds(servers.map((server) => server.item.id)),
      this.interconnect.serverMembers(networks.map((network) => network.id)),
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
    await this.access(id, actor);

    return (await this.changes.findRecent(id, HISTORY_LIMIT)).map((change) => ({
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

    const [node] = await this.nodes.findByItemIds([itemId]);
    const available = !server.missing.includes('interconnect_missing');
    const owner = actor.asAdmin ? { userId: server.subscription.userId } : {};

    if (node) {
      const [dto] = await this.toDtos(await this.swarms.findByIds([node.swarmId]), actor);

      return { ...owner, swarm: dto ?? null, node: toNodeDto(node, server), available, joinable: [] };
    }

    const joinable = (await this.swarms.findByUserId(server.subscription.userId)).filter(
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
      ? await this.offering.findAvailableModuleKeys(userId, modules)
      : await this.offering.findOfferedModuleKeys(modules);

    return available.length === modules.length;
  }

  // ---- swarm ----

  async create(dto: SwarmCreateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const userId = requireUser(actor);
    const name = checkedName(dto.name);
    const [network] = await this.interconnect.findNetworks([dto.networkId]);

    if (!network || network.userId !== userId) throw new NotFoundException('Network not found');

    if ((await this.swarms.findByUserId(userId)).length >= MAX_SWARMS_PER_CUSTOMER) {
      throw limitReached(`At most ${MAX_SWARMS_PER_CUSTOMER} swarms are allowed`);
    }

    await this.assertFreeName(userId, name);

    const nodes = dto.nodes ?? [];

    await this.assertAssignable(userId, nodes);

    if (nodes.length > 0 && !nodes.some((node) => node.role === 'manager')) {
      throw new BadRequestException('A swarm needs at least one manager');
    }

    const swarm = await this.swarms.create({
      userId,
      name,
      description: dto.description?.trim() ?? '',
      networkId: network.id,
    });

    try {
      await this.assign(swarm, nodes);
    } catch (error: unknown) {
      await this.swarms.delete(swarm.id);
      throw error;
    }

    // Keeps the network while the swarm is planned; ports open when it starts.
    await this.interconnect.setUse({
      networkId: network.id,
      module: CONTAINER_MANAGER_MODULE_KEY,
      ref: swarm.id,
      label: `Swarm ${name}`,
      memberIds: [],
      ports: SWARM_PORTS.map((port) => ({ ...port })),
    });
    await this.events.requested(swarm, actor, 'swarm', 'create', swarm.id, { name, nodes: nodes.length });
    this.reconciler.trigger(swarm.id);

    return await this.get(swarm.id, actor);
  }

  async update(id: string, dto: SwarmUpdateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.changeable(id, actor);
    const name = dto.name === undefined ? swarm.name : checkedName(dto.name);

    if (name !== swarm.name) await this.assertFreeName(swarm.userId, name);

    await this.swarms.patch(id, {
      name,
      ...(dto.description === undefined ? {} : { description: dto.description.trim() }),
    });
    await this.events.requested(swarm, actor, 'swarm', 'update', id, { name });
    this.reconciler.trigger(id);

    return await this.get(id, actor);
  }

  /**
   * Every server leaves; stacks and their containers are gone afterwards. `force`: does not wait for dead servers.
   * `confirm`: services with local data stop, their data stays on the servers.
   */
  async dissolve(id: string, { force = false, confirm }: SwarmLeaveOptions, actor: SwarmActor): Promise<void> {
    const swarm = await this.access(id, actor);

    if (!swarm.clusterId && swarm.state === 'planned' && !(await this.hasTouchedServers(id))) {
      await this.interconnect.removeUse(CONTAINER_MANAGER_MODULE_KEY, id);
      await this.swarms.delete(id);
      await this.events.dissolved(swarm, actor);

      return;
    }

    if (swarm.state !== 'dissolving') {
      this.storage.assertConfirmed(await this.storage.affected(swarm), confirm, ['dissolve', id, force]);
    }

    await this.swarms.patch(id, { state: 'dissolving', dissolveForce: force || swarm.dissolveForce });
    await this.events.requested(swarm, actor, 'swarm', 'dissolve', id, { force });
    this.reconciler.trigger(id, 0);
  }

  /** Looks again now: failed joins and stacks are tried anew. */
  async retry(id: string, actor: SwarmActor): Promise<SwarmDetailDto> {
    await this.access(id, actor);

    for (const stack of await this.stacks.findBySwarmId(id)) {
      if (stack.state === 'failed') await this.stacks.requeue(stack);
    }

    this.reconciler.trigger(id, 0);

    return await this.get(id, actor);
  }

  // ---- recovery ----

  /** Whether the swarm can start again with one of its managers, as the servers say now. */
  async recoveryOptions(id: string, actor: SwarmActor): Promise<SwarmRecoveryDto> {
    return await this.recovery.options(await this.access(id, actor));
  }

  /**
   * The swarm lost the majority of its managers for good: one that is left starts it again on its own. While the chosen
   * one does not answer any more, another can be chosen.
   */
  async recover(id: string, dto: SwarmRecoveryRequestDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const before = await this.recoverable(id, actor);
    const looks = await this.recovery.check(before, dto);
    const begun = await this.reconciler.exclusively(
      id,
      async () => {
        const swarm = await this.recoverable(id, actor);
        const nodes = await this.nodes.findBySwarmIds([id]);
        const chosen = nodes.find(({ reason }) => reason === 'recovering')?.id;

        // Somebody else was faster while the servers were asked.
        if (
          swarm.state === 'recovering' &&
          chosen !== looks.find(({ node }) => node.reason === 'recovering')?.node.id
        ) {
          throw recovering();
        }

        await this.recovery.begin(swarm, dto.nodeId, looks, nodes, actor);

        return true;
      },
      RECOVERY_WAIT_S,
    );

    if (!begun) throw new ConflictException('The swarm is being checked right now: try again in a moment');

    this.reconciler.trigger(id, 0);

    return await this.get(id, actor);
  }

  private async recoverable(id: string, actor: SwarmActor): Promise<ContainerSwarmEntity> {
    const swarm = await this.access(id, actor);

    if (!swarm.clusterId || !['unreachable', 'recovering'].includes(swarm.state)) {
      throw new ConflictException({
        message: 'The swarm can be managed: there is nothing to recover',
        code: SWARM_RECOVERY_REFUSED_CODE,
        reason: 'working',
      });
    }

    return swarm;
  }

  // ---- nodes ----

  async addNodes(id: string, nodes: SwarmNodeAssignDto[], actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.changeable(id, actor);
    const existing = await this.nodes.findBySwarmIds([id]);

    if (existing.length + nodes.length > MAX_SWARM_NODES) {
      throw limitReached(`At most ${MAX_SWARM_NODES} servers are allowed per swarm`);
    }

    await this.assertAssignable(swarm.userId, nodes);

    for (const node of await this.assign(swarm, nodes)) {
      await this.events.requested(swarm, actor, 'node', 'join', node.id, { role: node.role });
    }

    this.reconciler.trigger(id);

    return await this.get(id, actor);
  }

  async updateNode(id: string, nodeId: string, dto: SwarmNodeUpdateDto, actor: SwarmActor): Promise<SwarmDetailDto> {
    const swarm = await this.changeable(id, actor);
    const node = await this.node(id, nodeId);

    if (node.state === 'leaving') throw new ConflictException('The server is leaving the swarm');

    if (dto.role === 'worker' && node.role === 'manager') {
      await this.assertOtherManager(swarm, node);
      await this.assertMajority(swarm, node, true);
    }

    const affected = [
      ...(dto.availability === 'drain' && node.availability !== 'drain'
        ? await this.storage.affected(swarm, [node])
        : []),
      ...(dto.role && dto.role !== node.role ? await this.storage.affectedByRole(swarm, node, dto.role) : []),
    ];

    this.storage.assertConfirmed([...new Map(affected.map((row) => [row.id, row])).values()], dto.confirm, [
      'update',
      id,
      nodeId,
      dto.role ?? null,
      dto.availability ?? null,
    ]);

    const patch = {
      ...(dto.role ? { role: dto.role } : {}),
      ...(dto.availability ? { availability: dto.availability } : {}),
    };

    if (Object.keys(patch).length > 0) {
      // A recovery may have started during the checks.
      await this.changeable(id, actor);
      await this.nodes.patch(nodeId, patch);
      await this.events.requested(swarm, actor, 'node', 'update', nodeId, patch);
      this.reconciler.trigger(id);
    }

    return await this.get(id, actor);
  }

  /** The server leaves after it was emptied. `force`: it does not answer any more and is only taken off the list. */
  async removeNode(
    id: string,
    nodeId: string,
    { force = false, confirm, formerManager = false }: SwarmLeaveOptions,
    actor: SwarmActor,
  ): Promise<SwarmDetailDto> {
    const swarm = await this.changeable(id, actor);
    const node = await this.node(id, nodeId);

    // Nothing is left to go on with once the service ended.
    if (
      force &&
      !formerManager &&
      isFormerManager(node) &&
      (await this.servers.find(node.subscriptionId, node.itemId))
    ) {
      throw new ConflictException({
        message:
          'This manager is from before a recovery of the swarm. Removed now, it could go on as a second swarm with the same services when it comes back, and Decabill could not stop that. It joins again on its own once it answers. Confirm with formerManager only if it was deleted or installed anew',
        code: SWARM_FORMER_MANAGER_CODE,
      });
    }

    if (swarm.clusterId && node.dockerNodeId) {
      const joined = (await this.nodes.findBySwarmIds([id])).filter((entry) => entry.dockerNodeId);

      if (joined.length === 1) {
        throw new ConflictException({
          message: 'This is the only server of the swarm: dissolve the swarm instead',
          code: SWARM_IN_USE_CODE,
        });
      }

      if ((node.actualRole ?? node.role) === 'manager') {
        await this.assertOtherManager(swarm, node);

        if (node.state !== 'leaving') await this.assertMajority(swarm, node, !force);
      }
    }

    if (node.state !== 'leaving') {
      this.storage.assertConfirmed(await this.storage.affected(swarm, [node]), confirm, ['remove', id, nodeId, force]);
    }

    if (!swarm.clusterId && swarm.state === 'planned' && !node.address) {
      await this.nodes.delete(nodeId);
    } else {
      // A recovery may have started during the checks.
      await this.changeable(id, actor);
      await this.nodes.patch(nodeId, {
        state: 'leaving',
        forceRemove: force || node.forceRemove,
        leavingSince: node.leavingSince ?? new Date(),
        // It still must not speak for the swarm.
        ...(isFormerManager(node) ? {} : { reason: null }),
        error: null,
      });
    }

    await this.events.requested(swarm, actor, 'node', 'leave', nodeId, { force });
    this.reconciler.trigger(id);

    return await this.get(id, actor);
  }

  // ---- for the module ----

  /** Name of the swarm a service is (or is becoming) a node of. */
  async swarmOfService(ctx: { subscriptionId?: string; itemId?: string }): Promise<ContainerSwarmEntity | null> {
    const nodes = ctx.itemId
      ? await this.nodes.findByItemIds([ctx.itemId])
      : ctx.subscriptionId
        ? await this.nodes.findBySubscriptionId(ctx.subscriptionId)
        : [];
    const node = nodes.find((entry) => entry.dockerNodeId || entry.address);

    return node ? ((await this.swarms.findByIds([node.swarmId]))[0] ?? null) : null;
  }

  /** Planned nodes of a service whose Containers add-on goes away. */
  async forgetService(itemId: string): Promise<void> {
    for (const node of await this.nodes.findByItemIds([itemId])) await this.nodes.delete(node.id);
  }

  /** Ports a swarm uses on each of its servers: Docker's own and the published ones (routing mesh). */
  async portClaims(itemId: string): Promise<HostPortClaim[]> {
    const [node] = await this.nodes.findByItemIds([itemId]);
    const [swarm] = node ? await this.swarms.findByIds([node.swarmId]) : [];

    if (!swarm) return [];

    const label = `Swarm ${swarm.name}`;

    return [
      ...SWARM_PORTS.map((port) => ({ protocol: port.protocol, from: port.portFrom, to: port.portTo, label })),
      ...swarm.publishedPorts.map((port) => ({ protocol: port.protocol, from: port.port, to: port.port, label })),
    ];
  }

  // ---- checks ----

  /** The swarm, unless it belongs to somebody else. */
  async access(id: string, actor: SwarmActor): Promise<ContainerSwarmEntity> {
    const swarm = actor.asAdmin
      ? await this.swarms.findById(id)
      : await this.swarms.findByIdAndUserId(id, requireUser(actor));

    if (!swarm) throw new NotFoundException('Swarm not found');

    return swarm;
  }

  async changeable(id: string, actor: SwarmActor): Promise<ContainerSwarmEntity> {
    const swarm = await this.access(id, actor);

    if (swarm.state === 'dissolving') throw new ConflictException('The swarm is being dissolved');

    if (swarm.state === 'recovering') throw recovering();

    return swarm;
  }

  private async node(swarmId: string, nodeId: string): Promise<ContainerSwarmNodeEntity> {
    const node = await this.nodes.findByIdAndSwarmId(nodeId, swarmId);

    if (!node) throw new NotFoundException('Server not found in this swarm');

    return node;
  }

  private async hasTouchedServers(swarmId: string): Promise<boolean> {
    return (await this.nodes.findBySwarmIds([swarmId])).some((node) => !!node.address);
  }

  private async assertFreeName(userId: string, name: string): Promise<void> {
    if (await this.swarms.findByUserIdAndName(userId, name)) {
      throw new ConflictException('A swarm with this name exists already');
    }
  }

  /** While other servers stay, one of them has to be a manager that is really in the swarm. */
  private async assertOtherManager(swarm: ContainerSwarmEntity, node: ContainerSwarmNodeEntity): Promise<void> {
    const others = (await this.nodes.findBySwarmIds([swarm.id])).filter(
      (entry) => entry.id !== node.id && entry.state !== 'leaving',
    );
    const enough = others.some(
      (entry) =>
        entry.role === 'manager' &&
        (!swarm.clusterId || (!!entry.dockerNodeId && entry.actualRole === 'manager' && entry.state === 'ready')),
    );

    if (!enough) {
      throw new ConflictException({
        message: 'This is the last manager: make another server a manager first',
        code: SWARM_LAST_MANAGER_CODE,
      });
    }
  }

  /**
   * The managers that stay have to be able to decide without this one. A manager that is being demoted or taken out
   * counts until Docker has taken its vote, but is not relied on. `answers`: it has to take part itself.
   */
  private async assertMajority(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    answers: boolean,
  ): Promise<void> {
    if (!swarm.clusterId || !node.dockerNodeId || node.actualRole !== 'manager') return;

    if (answers && node.state !== 'ready') {
      throw new ConflictException({
        message:
          'This manager does not answer: wait until it is back. Take it out without an answer only if it never comes back',
        code: SWARM_MANAGER_DOWN_CODE,
      });
    }

    const managers = (await this.nodes.findBySwarmIds([swarm.id]))
      .filter((entry) => entry.dockerNodeId && entry.actualRole === 'manager' && !isFormerManager(entry))
      .map(({ id, role, state }) => ({ id, certain: role === 'manager' && state === 'ready' }));

    if (!keepsMajority(managers, node.id)) {
      throw new ConflictException({
        message:
          'Without this manager, the others would have no majority: wait until all managers answer and changes of roles are done',
        code: SWARM_MAJORITY_CODE,
      });
    }
  }

  /** Own servers that are in no swarm yet. */
  private async assertAssignable(userId: string, nodes: readonly SwarmNodeAssignDto[]): Promise<void> {
    if (new Set(nodes.map((node) => node.itemId)).size !== nodes.length) {
      throw new BadRequestException('A server is listed twice');
    }

    const servers: Map<string, SwarmServer> = await this.servers.findAll(nodes);

    if (nodes.some((node) => servers.get(node.itemId)?.subscription.userId !== userId)) {
      throw new NotFoundException('Server not found');
    }

    if ((await this.nodes.findByItemIds(nodes.map((node) => node.itemId))).length > 0) throw serviceTaken();
  }

  private async assign(
    swarm: ContainerSwarmEntity,
    nodes: readonly SwarmNodeAssignDto[],
  ): Promise<ContainerSwarmNodeEntity[]> {
    const created: ContainerSwarmNodeEntity[] = [];

    try {
      for (const { subscriptionId, itemId, role } of nodes) {
        created.push(await this.nodes.create({ swarmId: swarm.id, subscriptionId, itemId, role }));
      }
    } catch (error: unknown) {
      for (const node of created) await this.nodes.delete(node.id);

      // Assigned to another swarm at the same moment.
      throw (error as { code?: string })?.code === POSTGRES_UNIQUE_VIOLATION ? serviceTaken() : error;
    }

    return created;
  }

  // ---- mapping ----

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

    const networks = await this.interconnect.findNetworks(swarms.map((swarm) => swarm.networkId));

    return new Map(networks.map((network) => [network.id, network.name]));
  }

  private async toDtos(swarms: ContainerSwarmEntity[], actor: SwarmActor): Promise<SwarmDto[]> {
    const ids = swarms.map((swarm) => swarm.id);
    const [names, nodes, stackCounts] = await Promise.all([
      this.networkNames(swarms),
      this.nodes.findBySwarmIds(ids),
      this.stacks.countBySwarmIds(ids),
    ]);
    // Only cancelled managers matter here.
    const managers = await this.servers.findAll(nodes.filter((node) => node.role === 'manager'));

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

function requireUser(actor: SwarmActor): string {
  if (!actor.userId) throw new BadRequestException('User not authenticated');

  return actor.userId;
}

function checkedName(raw: string): string {
  const name = raw.trim();

  if (!name || name.length > 64 || !SWARM_NAME_PATTERN.test(name)) {
    throw new BadRequestException('The name may use letters, digits, spaces and _ . , : ( ) / + -');
  }

  return name;
}

function recovering(): ConflictException {
  return new ConflictException({ message: 'The swarm is being recovered', code: SWARM_RECOVERING_CODE });
}

function limitReached(message: string): ConflictException {
  return new ConflictException({ message, code: SWARM_LIMIT_REACHED_CODE });
}

function serviceTaken(): ConflictException {
  return new ConflictException({
    message: 'A server can be part of one swarm only',
    code: SWARM_SERVICE_TAKEN_CODE,
  });
}

function toNodeDto(node: ContainerSwarmNodeEntity, server: SwarmServer | undefined): SwarmNodeDto {
  return {
    id: node.id,
    subscriptionId: node.subscriptionId,
    itemId: node.itemId,
    subscriptionNumber: server?.subscription.number ?? null,
    name: server?.name ?? null,
    hostname: server?.item.hostname?.trim() || null,
    role: node.role,
    actualRole: node.actualRole,
    availability: node.availability,
    state: node.state,
    reason: node.reason,
    error: node.error,
    leader: node.leader,
    taskCount: node.taskCount,
    address: node.address,
    endsAt: server?.endsAt?.toISOString() ?? null,
    joinedAt: node.joinedAt?.toISOString() ?? null,
  };
}
