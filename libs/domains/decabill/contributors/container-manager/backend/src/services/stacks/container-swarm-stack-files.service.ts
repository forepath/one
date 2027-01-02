import {
  CONTAINER_MANAGER_MODULE_KEY,
  type ContainerProjectOwner,
  type SwarmActor,
} from '@decabill/container-manager-api';
import { PORT_CLAIMS, type PortClaimsApi } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { CONTAINER_MANAGER_OWNED_BY_MODULE_CODE } from '../../constants/container-manager.constants';
import {
  MAX_SWARM_PUBLISHED_PORTS,
  SWARM_PORT_IN_USE_CODE,
  SWARM_PORTS,
} from '../../constants/container-swarm.constants';
import type { SwarmStackCreateDto, SwarmStackDetailDto, SwarmStackSaveDto } from '../../dto/container-swarm.dto';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import type { ComposeCheck, ComposeInspection, PublishedPortRange } from '../../types/compose-files.types';
import type { CheckedFiles } from '../../types/swarm-stacks.types';
import type { StackStoragePlan } from '../../types/swarm-volumes.types';
import { ComposeDocumentError } from '../../utils/compose/compose-document-error.utils';
import { moduleNetworkText } from '../../utils/compose/compose-labels.utils';
import { countPorts, firstSharedPort } from '../../utils/compose/compose-ports.utils';
import { composeFileException } from '../../utils/compose/compose-project-checks.utils';
import { assertComposeFileSizes } from '../../utils/compose/compose-projects.utils';
import { parseEnvFile } from '../../utils/compose/env-file.utils';
import {
  assertNotRemoving,
  assertRoomFor,
  checkInput,
  customerErrors,
  stackCustomerOf,
  tooManyPorts,
} from '../../utils/swarms/stack-checks.utils';
import { ContainerComposeFilesService } from '../projects/container-compose-files.service';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';
import { ContainerSwarmQueriesService } from '../swarms/container-swarm-queries.service';
import { ContainerSwarmScheduleService } from '../swarms/container-swarm-schedule.service';
import { ContainerSwarmStoragePlanService } from '../volumes/container-swarm-storage-plan.service';
import { ContainerSwarmVolumeQueriesService } from '../volumes/container-swarm-volume-queries.service';

/** Checks and saves the files of stacks. They are deployed in the background. */
@Injectable()
export class ContainerSwarmStackFilesService {
  constructor(
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly events: ContainerSwarmEventsService,
    private readonly composeFiles: ContainerComposeFilesService,
    @Inject(PORT_CLAIMS) private readonly portClaims: PortClaimsApi,
    private readonly schedule: ContainerSwarmScheduleService,
    private readonly queries: ContainerSwarmQueriesService,
    private readonly storagePlan: ContainerSwarmStoragePlanService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
  ) {}

  async create(
    swarm: ContainerSwarmEntity,
    dto: SwarmStackCreateDto,
    { files, check }: CheckedFiles,
    actor: SwarmActor,
    stackOwner?: ContainerProjectOwner,
  ): Promise<ContainerSwarmStackEntity> {
    const swarmId = swarm.id;
    const existing = await this.stacks.listBySwarmId(swarmId);

    assertRoomFor(dto.name, existing);

    await this.assertPortsFree(swarm, check.ports, existing);

    const stack = await this.storagePlan.apply(
      swarm,
      await this.planStorage(swarm, dto.name, check, dto.volumes),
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

  async save(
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

  async saveFiles(
    swarm: ContainerSwarmEntity,
    stack: ContainerSwarmStackEntity,
    { files, check }: CheckedFiles,
    action: string,
    actor: SwarmActor,
    choices?: SwarmStackSaveDto['volumes'],
  ): Promise<void> {
    const others = (await this.stacks.listBySwarmId(swarm.id)).filter((entry) => entry.id !== stack.id);

    await this.assertPortsFree(swarm, check.ports, others);
    await this.storagePlan.apply(
      swarm,
      await this.planStorage(swarm, stack.name, check, choices),
      async (stacks) => await stacks.requeue(stack, { ...files, publishedPorts: check.ports }),
    );
    await this.requested(swarm, actor, action, stack);
  }

  async release(swarm: ContainerSwarmEntity, stack: ContainerSwarmStackEntity, actor: SwarmActor): Promise<void> {
    await this.storagePlan.forgetStack(swarm.id, stack.name, async (stacks) => {
      if (!swarm.clusterId) await stacks.delete(stack.id);
      else await stacks.markRemoving(stack);
    });
    await this.requested(swarm, actor, 'remove', stack);
  }

  async requested(
    swarm: ContainerSwarmEntity,
    actor: SwarmActor,
    action: string,
    stack: ContainerSwarmStackEntity,
  ): Promise<void> {
    await this.events.requested(swarm, actor, 'stack', action, stack.id, { stack: stack.name });
    this.schedule.trigger(swarm.id);
  }

  async planStorage(
    swarm: ContainerSwarmEntity,
    stack: string,
    check: ComposeCheck,
    choices: SwarmStackSaveDto['volumes'],
  ): Promise<StackStoragePlan> {
    return await this.storagePlan.plan(swarm, { stack, storage: check.storage, choices: choices ?? [] });
  }

  /** Published ports open on every node: nothing on any of the servers may use them. */
  async assertPortsFree(
    swarm: ContainerSwarmEntity,
    wanted: PublishedPortRange[],
    others: ContainerSwarmStackEntity[],
  ): Promise<void> {
    if (wanted.length === 0) return;

    const used = others.flatMap((stack) => stack.publishedPorts.map((range) => ({ ...range, label: stack.name })));

    if (countPorts(wanted) + countPorts(used) > MAX_SWARM_PUBLISHED_PORTS) throw tooManyPorts();

    const nodes = await this.nodes.listBySwarmIds([swarm.id]);
    const claims = [
      ...SWARM_PORTS.map((port) => ({ protocol: port.protocol, from: port.portFrom, to: port.portTo, label: 'Swarm' })),
      ...used,
      ...(
        await Promise.all(
          nodes.map((node) => this.portClaims.listClaimsOfOthers(CONTAINER_MANAGER_MODULE_KEY, node.itemId)),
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
  async checkedFiles(swarm: ContainerSwarmEntity, dto: SwarmStackSaveDto, owned = false): Promise<CheckedFiles> {
    const { composeYaml } = dto;
    const env = dto.env ?? '';

    if (!composeYaml.trim()) throw new BadRequestException('The compose file is empty');

    const check = await customerErrors(async () => {
      assertComposeFileSizes({ composeYaml, env });

      return await this.composeFiles.run(stackCustomerOf(swarm), 'check', composeYaml, checkInput(env));
    });

    if (check.reserved && !owned) {
      throw new BadRequestException('The io.decabill.owner labels are reserved for add-ons that manage a project');
    }

    if (check.moduleNetwork && !owned) throw new BadRequestException(moduleNetworkText(check.moduleNetwork));

    if (check.limits.length === 0) throw new BadRequestException('The compose file has no services');

    return { files: { composeYaml, envFile: env || null }, check };
  }

  async toDetail(swarm: ContainerSwarmEntity, stack: ContainerSwarmStackEntity): Promise<SwarmStackDetailDto> {
    let inspection: ComposeInspection = { limits: [], hints: [] };

    try {
      inspection = await this.composeFiles.run(
        stackCustomerOf(swarm),
        'inspect',
        stack.composeYaml,
        parseEnvFile(stack.envFile ?? ''),
      );
    } catch (error: unknown) {
      // Checked when it was saved; the file itself is still shown.
      if (!(error instanceof ComposeDocumentError)) throw composeFileException(error) ?? error;
    }

    return {
      ...this.queries.toStackDto(stack, await this.volumeQueries.waitingStacks(swarm.id)),
      composeYaml: stack.composeYaml,
      env: stack.envFile ?? '',
      ...inspection,
      volumes: await this.volumeQueries.list(swarm, stack.name),
    };
  }

  async stack(swarmId: string, stackId: string): Promise<ContainerSwarmStackEntity> {
    const stack = await this.stacks.findByIdAndSwarmId(stackId, swarmId);

    if (!stack) throw new NotFoundException('Stack not found');

    return stack;
  }

  /** A stack of the customer that can be changed: those of add-ons are changed there. */
  async ownStack(swarmId: string, stackId: string): Promise<ContainerSwarmStackEntity> {
    const stack = await this.stack(swarmId, stackId);

    this.assertNotOwned(stack);
    assertNotRemoving(stack);

    return stack;
  }

  assertNotOwned(stack: ContainerSwarmStackEntity): void {
    const stackOwner = this.queries.ownerOf(stack);

    if (!stackOwner) return;

    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      code: CONTAINER_MANAGER_OWNED_BY_MODULE_CODE,
      message: `Managed by ${stackOwner.label}`,
      owner: stackOwner,
    });
  }
}
