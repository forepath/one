import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PortClaimsService } from '../../../contributor-host/port-claims.service';
import {
  CONTAINER_MANAGER_MODULE_KEY,
  CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
} from '../constants/container-manager.constants';
import {
  MAX_SWARM_PUBLISHED_PORTS,
  MAX_SWARM_STACKS,
  SWARM_LIMIT_REACHED_CODE,
  SWARM_NOT_RUNNING_CODE,
  SWARM_OBJECT_ID_PATTERN,
  SWARM_PORT_IN_USE_CODE,
  SWARM_PORTS,
  SWARM_TOO_MANY_PORTS_CODE,
} from '../constants/container-swarm.constants';
import type {
  SwarmStackPreviewDto,
  SwarmVolumeDecisionDto,
  SwarmVolumeDto,
  SwarmVolumeMoveDto,
} from '../dto/container-swarm-volume.dto';
import type {
  ContainerLimitsDto,
  SwarmLogsDto,
  SwarmServicesDto,
  SwarmStackCreateDto,
  SwarmStackDetailDto,
  SwarmStackPreviewRequestDto,
  SwarmStackSaveDto,
} from '../dto/container-swarm.dto';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import {
  countPorts,
  firstSharedPort,
  parseEnvFile,
  type PublishedPortRange,
  TooManyPortsError,
} from '../utils/container-compose-document.utils';
import type { ComposeCheck, ComposeCheckInput, ComposeInspection } from '../utils/container-compose-jobs.utils';
import { assertComposeFileSizes, moduleNetworkText } from '../utils/container-manager-compose.utils';
import { checkedLimits, clipLogOutput } from '../utils/container-manager-limits.utils';
import {
  SWARM_SERVICES_SCRIPT,
  swarmServiceLogsScript,
  swarmServiceRestartScript,
  swarmServiceScaleScript,
  swarmStackRestartScript,
} from '../utils/container-swarm-scripts.utils';
import { parseSwarmServices } from '../utils/container-swarm-state.utils';
import { swarmServiceSpecScript, swarmVolumeServicesScript } from '../utils/container-swarm-volume-scripts.utils';
import { ComposeDocumentError } from '../utils/container-yaml.utils';

import {
  composeFileException,
  type ComposeJobOwner,
  ContainerComposeFilesService,
} from './container-compose-files.service';
import { ContainerSwarmEventsService, type SwarmActor } from './container-swarm-events.service';
import { ContainerSwarmReconcilerService } from './container-swarm-reconciler.service';
import { ContainerSwarmStorageService, type StackStoragePlan } from './container-swarm-storage.service';
import { ContainerSwarmsService } from './container-swarms.service';

const DEFAULT_LOG_TAIL = 200;
const MAX_LOG_TAIL = 500;

/** Add-on that manages a stack, and what it is for there. */
export interface SwarmStackOwner {
  module: string;
  ref: string;
}

export type OwnedStackInput = Pick<SwarmStackCreateDto, 'name' | 'composeYaml' | 'env' | 'volumes'>;

interface CheckedFiles {
  files: { composeYaml: string; envFile: string | null };
  check: ComposeCheck;
}

/** What runs in a swarm: stacks (deployed in the background, also prepared for planned swarms) and their services. */
@Injectable()
export class ContainerSwarmWorkloadsService {
  constructor(
    private readonly swarmsService: ContainerSwarmsService,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly reconciler: ContainerSwarmReconcilerService,
    private readonly events: ContainerSwarmEventsService,
    private readonly composeFiles: ContainerComposeFilesService,
    private readonly storage: ContainerSwarmStorageService,
    private readonly portClaimsService: PortClaimsService,
  ) {}

  // ---- stacks ----

  async getStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmsService.access(swarmId, actor);

    return await this.toDetail(swarm, await this.stack(swarmId, stackId));
  }

  async createStack(swarmId: string, dto: SwarmStackCreateDto, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);

    return await this.toDetail(swarm, await this.create(swarm, dto, await this.checkedFiles(swarm, dto), actor));
  }

  private async create(
    swarm: ContainerSwarmEntity,
    dto: SwarmStackCreateDto,
    { files, check }: CheckedFiles,
    actor: SwarmActor,
    stackOwner?: SwarmStackOwner,
  ): Promise<ContainerSwarmStackEntity> {
    const swarmId = swarm.id;
    const existing = await this.stacks.findBySwarmId(swarmId);

    assertRoomFor(dto.name, existing);

    await this.assertPortsFree(swarm, check.ports, existing);

    const stack = await this.storage.apply(
      swarm,
      await this.storagePlan(swarm, dto.name, check, dto.volumes),
      async (stacks) =>
        await stacks.create({
          swarmId,
          name: dto.name,
          ...files,
          publishedPorts: check.ports,
          ownerModule: stackOwner?.module ?? null,
          ownerRef: stackOwner?.ref ?? null,
        }),
    );

    await this.requested(swarm, actor, 'create', stack);

    return stack;
  }

  async updateStack(
    swarmId: string,
    stackId: string,
    dto: SwarmStackSaveDto,
    actor: SwarmActor,
  ): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.ownStack(swarmId, stackId);

    return await this.save(swarm, stack, await this.checkedFiles(swarm, dto), 'update', actor, dto.volumes);
  }

  /** Local data of a stack and what has to be decided, without saving anything. */
  async previewStack(
    swarmId: string,
    dto: SwarmStackPreviewRequestDto,
    actor: SwarmActor,
  ): Promise<SwarmStackPreviewDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const { check } = await this.checkedFiles(swarm, dto);

    return { volumes: this.storage.preview(await this.storagePlan(swarm, dto.name, check, dto.volumes)) };
  }

  /** Writes limits into the compose file and deploys it. */
  async updateStackLimits(
    swarmId: string,
    stackId: string,
    services: Record<string, ContainerLimitsDto>,
    actor: SwarmActor,
  ): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.ownStack(swarmId, stackId);
    const limits = checkedLimits(services);
    const env = stack.envFile ?? '';
    const { composeYaml, check } = await customerErrors(() =>
      this.composeFiles.run(owner(swarm), 'limitStack', stack.composeYaml, limits, checkInput(env)),
    );

    return await this.save(swarm, stack, { files: { composeYaml, envFile: stack.envFile }, check }, 'limits', actor);
  }

  async redeployStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.ownStack(swarmId, stackId);

    await this.stacks.requeue(stack);
    await this.requested(swarm, actor, 'redeploy', stack);

    return await this.toDetail(swarm, stack);
  }

  /** Removes the services of the stack; its volumes stay on the servers. */
  async removeStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.stack(swarmId, stackId);

    this.assertNotOwned(stack);
    await this.release(swarm, stack, actor);
  }

  private async release(
    swarm: ContainerSwarmEntity,
    stack: ContainerSwarmStackEntity,
    actor: SwarmActor,
  ): Promise<void> {
    await this.storage.forgetStack(swarm.id, stack.name, async (stacks) => {
      if (!swarm.clusterId) await stacks.delete(stack.id);
      else await stacks.markRemoving(stack);
    });
    await this.requested(swarm, actor, 'remove', stack);
  }

  // ---- stacks of add-ons (module API) ----

  /** As {@link previewStack}, for a file an add-on wrote; everything else {@link deployOwned} refuses is checked too. */
  async previewOwned(
    swarmId: string,
    stackOwner: SwarmStackOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<SwarmStackPreviewDto> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stacks = await this.stacks.findBySwarmId(swarmId);
    const others = stacks.filter((stack) => stack.name !== input.name || !isOwnedBy(stack, stackOwner));

    if (others.length === stacks.length) assertRoomFor(input.name, stacks);

    const { check } = await this.checkedFiles(swarm, input, true);

    await this.assertPortsFree(swarm, check.ports, others);

    return { volumes: this.storage.preview(await this.storagePlan(swarm, input.name, check, input.volumes)) };
  }

  /** Creates or changes the stack; one of the same name that belongs to somebody else is never touched. */
  async deployOwned(
    swarmId: string,
    stackOwner: SwarmStackOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<ContainerSwarmStackEntity> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const existing = (await this.stacks.findBySwarmId(swarmId)).find(({ name }) => name === input.name);

    if (existing && !isOwnedBy(existing, stackOwner)) {
      throw new ConflictException(`A stack named ${input.name} already exists in this swarm`);
    }

    const checked = await this.checkedFiles(swarm, input, true);

    if (!existing) return await this.create(swarm, input, checked, actor, stackOwner);

    assertNotRemoving(existing);
    await this.saveFiles(swarm, existing, checked, 'update', actor, input.volumes);

    return existing;
  }

  async redeployOwned(
    swarmId: string,
    stackOwner: SwarmStackOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<ContainerSwarmStackEntity> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.findOwned(swarmId, stackOwner, name);

    if (!stack) throw new NotFoundException('Stack not found');

    assertNotRemoving(stack);
    await this.stacks.requeue(stack);
    await this.requested(swarm, actor, 'redeploy', stack);

    return stack;
  }

  /** Ids of the volumes only this stack uses: the data it leaves behind. Empty once it is being removed. */
  async ownedVolumes(swarmId: string, stackOwner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<string[]> {
    const swarm = await this.swarmsService.access(swarmId, actor);

    if (!(await this.findOwned(swarmId, stackOwner, name))) return [];

    return (await this.storage.list(swarm, name))
      .filter(({ services }) => services.every((service) => service.startsWith(`${name}_`)))
      .map(({ id }) => id);
  }

  /** Nothing to do when the stack is gone or going; its volumes stay. */
  async removeOwned(swarmId: string, stackOwner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.access(swarmId, actor);
    const stack = await this.findOwned(swarmId, stackOwner, name);

    if (stack && stack.state !== 'removing') await this.release(swarm, stack, actor);
  }

  /** New containers for every service of the stack; one-time services are left alone. */
  async restartOwned(swarmId: string, stackOwner: SwarmStackOwner, name: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const stack = await this.findOwned(swarmId, stackOwner, name);

    if (!stack?.claimed) throw new NotFoundException('Stack not found');

    await this.onManager(swarm, swarmStackRestartScript(name, stackOwner));
    await this.requested(swarm, actor, 'restart', stack);
  }

  async findOwned(
    swarmId: string,
    stackOwner: SwarmStackOwner,
    name: string,
  ): Promise<ContainerSwarmStackEntity | null> {
    return (
      (await this.stacks.findBySwarmId(swarmId)).find((stack) => stack.name === name && isOwnedBy(stack, stackOwner)) ??
      null
    );
  }

  // ---- services ----

  async listServices(swarmId: string, actor: SwarmActor): Promise<SwarmServicesDto> {
    const swarm = await this.swarmsService.access(swarmId, actor);
    const collectedAt = new Date().toISOString();

    if (!swarm.clusterId) return { services: [], collectedAt };

    const result = await this.onManager(swarm, SWARM_SERVICES_SCRIPT);
    const stacks = new Map((await this.stacks.findBySwarmId(swarmId)).map((stack) => [stack.name, stack]));

    return {
      services: parseSwarmServices(result.stdout ?? '').map((service) => {
        const stack = stacks.get(service.stack ?? '');

        return { ...service, owner: stack ? this.swarmsService.ownerOf(stack) : null };
      }),
      collectedAt,
    };
  }

  /** Until the next deploy of the stack, whose file has the lasting number. */
  async scaleService(swarmId: string, serviceId: string, replicas: number, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const id = serviceObjectId(serviceId);

    await this.assertServiceChange(swarm, id, replicas);
    await this.onManager(swarm, swarmServiceScaleScript(id, replicas));
    await this.events.requested(swarm, actor, 'service', 'scale', id, { replicas });
  }

  async restartService(swarmId: string, serviceId: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const id = serviceObjectId(serviceId);

    await this.assertServiceChange(swarm, id, null);
    await this.onManager(swarm, swarmServiceRestartScript(id));
    await this.events.requested(swarm, actor, 'service', 'restart', id);
  }

  async serviceLogs(
    swarmId: string,
    serviceId: string,
    tail: number | undefined,
    actor: SwarmActor,
  ): Promise<SwarmLogsDto> {
    const swarm = await this.swarmsService.access(swarmId, actor);
    const id = serviceObjectId(serviceId);
    const lines =
      Number.isFinite(tail) && (tail as number) >= 1
        ? Math.min(Math.trunc(tail as number), MAX_LOG_TAIL)
        : DEFAULT_LOG_TAIL;
    // Logs may hold anything an application prints: not kept in the agent's history.
    const result = await this.onManager(swarm, swarmServiceLogsScript(id, lines), { sensitive: true });

    return { serviceId: id, ...clipLogOutput(result.stdout ?? ''), tail: lines, collectedAt: new Date().toISOString() };
  }

  // ---- volumes ----

  async listVolumes(swarmId: string, actor: SwarmActor): Promise<SwarmVolumeDto[]> {
    return await this.storage.list(await this.swarmsService.access(swarmId, actor));
  }

  async decideVolume(
    swarmId: string,
    volumeId: string,
    dto: SwarmVolumeDecisionDto,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const { key } = await this.storage.decide(swarm, volumeId, dto);

    await this.events.requested(swarm, actor, 'volume', dto.action, volumeId, { volume: key });
    this.reconciler.trigger(swarmId);

    return await this.storage.list(swarm);
  }

  /** The way to another server is a decision of its own: nothing else changes the pin of used data. */
  async moveVolume(
    swarmId: string,
    volumeId: string,
    dto: SwarmVolumeMoveDto,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    const swarm = await this.swarmsService.changeable(swarmId, actor);
    const move = async () => await this.storage.move(swarm, volumeId, dto);
    // A pass that still works on the earlier decision would write over the new one.
    const moved = (await this.storage.volume(swarm, volumeId)).decision
      ? await this.reconciler.exclusively(swarmId, move)
      : await move();

    if (!moved) throw busySwarm();

    for (const { id, key } of moved) {
      await this.events.requested(swarm, actor, 'volume', dto.data === 'current' ? 'move_cancel' : 'move', id, {
        volume: key,
        ...(dto.data === 'current' ? {} : { data: dto.data }),
        ...(dto.serverOff ? { serverOff: true } : {}),
      });
    }

    this.reconciler.trigger(swarmId);

    return await this.storage.list(swarm);
  }

  /** Deletes data nobody uses, while no pass looks at the servers. Without `confirm` the answer shows what would go. */
  async deleteVolume(
    swarmId: string,
    volumeId: string,
    confirm: string | undefined,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    await this.swarmsService.changeable(swarmId, actor);

    const volumes = await this.reconciler.exclusively(swarmId, async () => {
      const swarm = await this.swarmsService.changeable(swarmId, actor);

      await this.storage.deleteData(
        swarm,
        volumeId,
        confirm,
        !!actor.asAdmin,
        async (id) =>
          swarm.clusterId
            ? ((await this.onManager(swarm, swarmVolumeServicesScript(id))).stdout ?? '').split('\n').filter(Boolean)
            : [],
        ({ key }, node) =>
          this.events.requested(swarm, actor, 'volume', 'delete', volumeId, { volume: key, ...(node ? { node } : {}) }),
      );

      return await this.storage.list(swarm);
    });

    if (!volumes) throw busySwarm();

    this.reconciler.trigger(swarmId);

    return volumes;
  }

  // ---- internals ----

  private async storagePlan(
    swarm: ContainerSwarmEntity,
    stack: string,
    check: ComposeCheck,
    choices: SwarmStackSaveDto['volumes'],
  ): Promise<StackStoragePlan> {
    return await this.storage.plan(swarm, { stack, storage: check.storage, choices: choices ?? [] });
  }

  private async assertServiceChange(swarm: ContainerSwarmEntity, id: string, replicas: number | null): Promise<void> {
    const { stdout } = await this.onManager(swarm, swarmServiceSpecScript(id));
    let spec: unknown = null;

    try {
      spec = JSON.parse((stdout ?? '').trim());
    } catch {
      // Handled below: what cannot be read is not changed.
    }

    if (!spec) throw new ConflictException('The service cannot be read');

    const stackName = (spec as { Labels?: Record<string, string> }).Labels?.['com.docker.stack.namespace'];
    const stack = (await this.stacks.findBySwarmId(swarm.id)).find(({ name }) => name === stackName);

    if (stack) this.assertNotOwned(stack);

    await this.storage.assertServiceChange(swarm, spec, replicas);
  }

  private async save(
    swarm: ContainerSwarmEntity,
    stack: ContainerSwarmStackEntity,
    checked: CheckedFiles,
    action: string,
    actor: SwarmActor,
    choices?: SwarmStackSaveDto['volumes'],
  ): Promise<SwarmStackDetailDto> {
    await this.saveFiles(swarm, stack, checked, action, actor, choices);

    return await this.toDetail(swarm, stack);
  }

  private async saveFiles(
    swarm: ContainerSwarmEntity,
    stack: ContainerSwarmStackEntity,
    { files, check }: CheckedFiles,
    action: string,
    actor: SwarmActor,
    choices?: SwarmStackSaveDto['volumes'],
  ): Promise<void> {
    const others = (await this.stacks.findBySwarmId(swarm.id)).filter((entry) => entry.id !== stack.id);

    await this.assertPortsFree(swarm, check.ports, others);
    await this.storage.apply(
      swarm,
      await this.storagePlan(swarm, stack.name, check, choices),
      async (stacks) => await stacks.requeue(stack, { ...files, publishedPorts: check.ports }),
    );
    await this.requested(swarm, actor, action, stack);
  }

  private async requested(
    swarm: ContainerSwarmEntity,
    actor: SwarmActor,
    action: string,
    stack: ContainerSwarmStackEntity,
  ): Promise<void> {
    await this.events.requested(swarm, actor, 'stack', action, stack.id, { stack: stack.name });
    this.reconciler.trigger(swarm.id);
  }

  private async stack(swarmId: string, stackId: string): Promise<ContainerSwarmStackEntity> {
    const stack = await this.stacks.findByIdAndSwarmId(stackId, swarmId);

    if (!stack) throw new NotFoundException('Stack not found');

    return stack;
  }

  /** A stack of the customer that can be changed: those of add-ons are changed there. */
  private async ownStack(swarmId: string, stackId: string): Promise<ContainerSwarmStackEntity> {
    const stack = await this.stack(swarmId, stackId);

    this.assertNotOwned(stack);
    assertNotRemoving(stack);

    return stack;
  }

  private assertNotOwned(stack: ContainerSwarmStackEntity): void {
    const stackOwner = this.swarmsService.ownerOf(stack);

    if (!stackOwner) return;

    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
      message: `Managed by ${stackOwner.label}`,
      owner: stackOwner,
    });
  }

  /** Published ports open on every node: nothing on any of the servers may use them. */
  private async assertPortsFree(
    swarm: ContainerSwarmEntity,
    wanted: PublishedPortRange[],
    others: ContainerSwarmStackEntity[],
  ): Promise<void> {
    if (wanted.length === 0) return;

    const used = others.flatMap((stack) => stack.publishedPorts.map((range) => ({ ...range, label: stack.name })));

    if (countPorts(wanted) + countPorts(used) > MAX_SWARM_PUBLISHED_PORTS) throw tooManyPorts();

    const nodes = await this.nodes.findBySwarmIds([swarm.id]);
    const claims = [
      ...SWARM_PORTS.map((port) => ({ protocol: port.protocol, from: port.portFrom, to: port.portTo, label: 'Swarm' })),
      ...used,
      ...(
        await Promise.all(
          nodes.map((node) => this.portClaimsService.listClaimsOfOthers(CONTAINER_MANAGER_MODULE_KEY, node.itemId)),
        )
      ).flat(),
    ];

    for (const claim of claims) {
      const shared = firstSharedPort(wanted, claim);

      if (shared) {
        throw new ConflictException({
          message: `Port ${shared.port}/${shared.protocol} is used by ${claim.label}`,
          code: SWARM_PORT_IN_USE_CODE,
        });
      }
    }
  }

  /** `owned`: written by an add-on, which sets the labels that are reserved for it. */
  private async checkedFiles(
    swarm: ContainerSwarmEntity,
    dto: SwarmStackSaveDto,
    owned = false,
  ): Promise<CheckedFiles> {
    const { composeYaml } = dto;
    const env = dto.env ?? '';

    if (!composeYaml.trim()) throw new BadRequestException('The compose file is empty');

    const check = await customerErrors(async () => {
      assertComposeFileSizes({ composeYaml, env });

      return await this.composeFiles.run(owner(swarm), 'check', composeYaml, checkInput(env));
    });

    if (check.reserved && !owned) {
      throw new BadRequestException('The io.decabill.owner labels are reserved for add-ons that manage a project');
    }

    if (check.moduleNetwork && !owned) throw new BadRequestException(moduleNetworkText(check.moduleNetwork));

    if (check.limits.length === 0) throw new BadRequestException('The compose file has no services');

    return { files: { composeYaml, envFile: env || null }, check };
  }

  private async toDetail(swarm: ContainerSwarmEntity, stack: ContainerSwarmStackEntity): Promise<SwarmStackDetailDto> {
    let inspection: ComposeInspection = { limits: [], hints: [] };

    try {
      inspection = await this.composeFiles.run(
        owner(swarm),
        'inspect',
        stack.composeYaml,
        parseEnvFile(stack.envFile ?? ''),
      );
    } catch (error: unknown) {
      // Checked when it was saved; the file itself is still shown.
      if (!(error instanceof ComposeDocumentError)) throw composeFileException(error) ?? error;
    }

    return {
      ...this.swarmsService.toStackDto(stack, await this.storage.waitingStacks(swarm.id)),
      composeYaml: stack.composeYaml,
      env: stack.envFile ?? '',
      ...inspection,
      volumes: await this.storage.list(swarm, stack.name),
    };
  }

  private async onManager(
    swarm: ContainerSwarmEntity,
    script: string,
    options: { sensitive?: boolean } = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'>> {
    const result = swarm.clusterId ? await this.reconciler.onManager(swarm.id, script, options) : null;

    if (!result) {
      throw new ConflictException({ message: 'No manager of the swarm answers', code: SWARM_NOT_RUNNING_CODE });
    }

    if (result.code !== 0) {
      const reason = (result.stderr ?? '').split('\n').find((line) => line.trim());

      throw new ConflictException(
        reason
          ?.replace(/^Error response from daemon:\s*/i, '')
          .trim()
          .slice(0, 300) || 'Docker refused the command',
      );
    }

    return result;
  }
}

function assertRoomFor(name: string, stacks: readonly ContainerSwarmStackEntity[]): void {
  if (stacks.some((stack) => stack.name === name)) {
    throw new ConflictException(`A stack named ${name} already exists in this swarm`);
  }

  if (stacks.length >= MAX_SWARM_STACKS) {
    throw new ConflictException({
      message: `At most ${MAX_SWARM_STACKS} stacks are allowed per swarm`,
      code: SWARM_LIMIT_REACHED_CODE,
    });
  }
}

function isOwnedBy(stack: ContainerSwarmStackEntity, { module, ref }: SwarmStackOwner): boolean {
  return stack.ownerModule === module && stack.ownerRef === ref;
}

function assertNotRemoving(stack: ContainerSwarmStackEntity): void {
  if (stack.state === 'removing') throw new ConflictException('The stack is being removed');
}

function checkInput(envText: string): ComposeCheckInput {
  return { envText, env: parseEnvFile(envText), portLimit: MAX_SWARM_PUBLISHED_PORTS };
}

function tooManyPorts(): BadRequestException {
  return new BadRequestException({
    message: `At most ${MAX_SWARM_PUBLISHED_PORTS} published ports are allowed per swarm`,
    code: SWARM_TOO_MANY_PORTS_CODE,
  });
}

function serviceObjectId(raw: string): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(raw)) throw new BadRequestException('Invalid service id');

  return raw;
}

function busySwarm(): ConflictException {
  return new ConflictException('The swarm is being changed at the moment: try again shortly');
}

function owner(swarm: ContainerSwarmEntity): ComposeJobOwner {
  return { customer: swarm.userId };
}

/** Problems of the file are the customer's to solve. */
async function customerErrors<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof TooManyPortsError) throw tooManyPorts();

    throw composeFileException(error) ?? error;
  }
}
