import type { ContainerProjectOwner, OwnedStackInput, SwarmActor } from '@decabill/container-manager-api';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { SwarmStackPreviewDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { assertNotRemoving, assertRoomFor, isOwnedBy } from '../../utils/swarms/stack-checks.utils';
import { swarmStackRestartScript } from '../../utils/swarms/swarm-stack-scripts.utils';
import { ContainerSwarmAccessService } from '../swarms/container-swarm-access.service';
import { ContainerSwarmStoragePlanService } from '../volumes/container-swarm-storage-plan.service';
import { ContainerSwarmVolumeQueriesService } from '../volumes/container-swarm-volume-queries.service';

import { ContainerSwarmManagerCommandsService } from './container-swarm-manager-commands.service';
import { ContainerSwarmStackFilesService } from './container-swarm-stack-files.service';

/** Stacks that other add-ons manage. */
@Injectable()
export class ContainerSwarmOwnedStacksService {
  constructor(
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly stackFiles: ContainerSwarmStackFilesService,
    private readonly storagePlan: ContainerSwarmStoragePlanService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
    private readonly managerCommands: ContainerSwarmManagerCommandsService,
  ) {}

  /** As {@link previewStack}, for a file an add-on wrote; everything else {@link deployOwned} refuses is checked too. */
  async previewOwned(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<SwarmStackPreviewDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stacks = await this.stacks.listBySwarmId(swarmId);
    const others = stacks.filter((stack) => stack.name !== input.name || !isOwnedBy(stack, stackOwner));

    if (others.length === stacks.length) assertRoomFor(input.name, stacks);

    const { check } = await this.stackFiles.checkedFiles(swarm, input, true);

    await this.stackFiles.assertPortsFree(swarm, check.ports, others);

    return {
      volumes: this.storagePlan.preview(await this.stackFiles.planStorage(swarm, input.name, check, input.volumes)),
    };
  }

  /** Creates or changes the stack; one of the same name that belongs to somebody else is never touched. */
  async deployOwned(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    input: OwnedStackInput,
    actor: SwarmActor,
  ): Promise<ContainerSwarmStackEntity> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const existing = (await this.stacks.listBySwarmId(swarmId)).find(({ name }) => name === input.name);

    if (existing && !isOwnedBy(existing, stackOwner)) {
      throw new ConflictException(`A stack named ${input.name} already exists in this swarm`);
    }

    const checked = await this.stackFiles.checkedFiles(swarm, input, true);

    if (!existing) return await this.stackFiles.create(swarm, input, checked, actor, stackOwner);

    assertNotRemoving(existing);
    await this.stackFiles.saveFiles(swarm, existing, checked, 'update', actor, input.volumes);

    return existing;
  }

  /** Ids of the volumes only this stack uses: the data it leaves behind. Empty once it is being removed. */
  async listOwnedVolumes(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<string[]> {
    const swarm = await this.swarmAccess.access(swarmId, actor);

    if (!(await this.findOwned(swarmId, stackOwner, name))) return [];

    return (await this.volumeQueries.list(swarm, name))
      .filter(({ services }) => services.every((service) => service.startsWith(`${name}_`)))
      .map(({ id }) => id);
  }

  /** Nothing to do when the stack is gone or going; its volumes stay. */
  async removeOwned(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<void> {
    const swarm = await this.swarmAccess.access(swarmId, actor);
    const stack = await this.findOwned(swarmId, stackOwner, name);

    if (stack && stack.state !== 'removing') await this.stackFiles.release(swarm, stack, actor);
  }

  /** New containers for every service of the stack; one-time services are left alone. */
  async restartOwned(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    name: string,
    actor: SwarmActor,
  ): Promise<void> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stack = await this.findOwned(swarmId, stackOwner, name);

    if (!stack?.claimed) throw new NotFoundException('Stack not found');

    await this.managerCommands.onManager(swarm, swarmStackRestartScript(name, stackOwner));
    await this.stackFiles.requested(swarm, actor, 'restart', stack);
  }

  async findOwned(
    swarmId: string,
    stackOwner: ContainerProjectOwner,
    name: string,
  ): Promise<ContainerSwarmStackEntity | null> {
    return (
      (await this.stacks.listBySwarmId(swarmId)).find((stack) => stack.name === name && isOwnedBy(stack, stackOwner)) ??
      null
    );
  }
}
