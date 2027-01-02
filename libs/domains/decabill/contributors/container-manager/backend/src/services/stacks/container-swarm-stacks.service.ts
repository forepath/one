import type { SwarmActor } from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import type { SwarmStackPreviewDto } from '../../dto/container-swarm-volume.dto';
import type {
  ContainerLimitsDto,
  SwarmStackCreateDto,
  SwarmStackDetailDto,
  SwarmStackPreviewRequestDto,
  SwarmStackSaveDto,
} from '../../dto/container-swarm.dto';
import { ContainerSwarmStacksRepository } from '../../repositories/container-swarm-stacks.repository';
import { checkedLimits } from '../../utils/docker/container-limits.utils';
import { checkInput, customerErrors, stackCustomerOf } from '../../utils/swarms/stack-checks.utils';
import { ContainerComposeFilesService } from '../projects/container-compose-files.service';
import { ContainerSwarmAccessService } from '../swarms/container-swarm-access.service';
import { ContainerSwarmStoragePlanService } from '../volumes/container-swarm-storage-plan.service';

import { ContainerSwarmStackFilesService } from './container-swarm-stack-files.service';

/** Stacks as customers change them. */
@Injectable()
export class ContainerSwarmStacksService {
  constructor(
    private readonly stacks: ContainerSwarmStacksRepository,
    private readonly composeFiles: ContainerComposeFilesService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly stackFiles: ContainerSwarmStackFilesService,
    private readonly storagePlan: ContainerSwarmStoragePlanService,
  ) {}

  async getStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmAccess.access(swarmId, actor);

    return await this.stackFiles.toDetail(swarm, await this.stackFiles.stack(swarmId, stackId));
  }

  async createStack(swarmId: string, dto: SwarmStackCreateDto, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);

    return await this.stackFiles.toDetail(
      swarm,
      await this.stackFiles.create(swarm, dto, await this.stackFiles.checkedFiles(swarm, dto), actor),
    );
  }

  async updateStack(
    swarmId: string,
    stackId: string,
    dto: SwarmStackSaveDto,
    actor: SwarmActor,
  ): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stack = await this.stackFiles.ownStack(swarmId, stackId);

    return await this.stackFiles.save(
      swarm,
      stack,
      await this.stackFiles.checkedFiles(swarm, dto),
      'update',
      actor,
      dto.volumes,
    );
  }

  /** Local data of a stack and what has to be decided, without saving anything. */
  async previewStack(
    swarmId: string,
    dto: SwarmStackPreviewRequestDto,
    actor: SwarmActor,
  ): Promise<SwarmStackPreviewDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const { check } = await this.stackFiles.checkedFiles(swarm, dto);

    return {
      volumes: this.storagePlan.preview(await this.stackFiles.planStorage(swarm, dto.name, check, dto.volumes)),
    };
  }

  /** Writes limits into the compose file and deploys it. */
  async updateStackLimits(
    swarmId: string,
    stackId: string,
    services: Record<string, ContainerLimitsDto>,
    actor: SwarmActor,
  ): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stack = await this.stackFiles.ownStack(swarmId, stackId);
    const limits = checkedLimits(services);
    const env = stack.envFile ?? '';
    const { composeYaml, check } = await customerErrors(() =>
      this.composeFiles.run(stackCustomerOf(swarm), 'limitStack', stack.composeYaml, limits, checkInput(env)),
    );

    return await this.stackFiles.save(
      swarm,
      stack,
      { files: { composeYaml, envFile: stack.envFile }, check },
      'limits',
      actor,
    );
  }

  async redeployStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<SwarmStackDetailDto> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stack = await this.stackFiles.ownStack(swarmId, stackId);

    await this.stacks.requeue(stack);
    await this.stackFiles.requested(swarm, actor, 'redeploy', stack);

    return await this.stackFiles.toDetail(swarm, stack);
  }

  /** Removes the services of the stack; its volumes stay on the servers. */
  async removeStack(swarmId: string, stackId: string, actor: SwarmActor): Promise<void> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const stack = await this.stackFiles.stack(swarmId, stackId);

    this.stackFiles.assertNotOwned(stack);
    await this.stackFiles.release(swarm, stack, actor);
  }
}
