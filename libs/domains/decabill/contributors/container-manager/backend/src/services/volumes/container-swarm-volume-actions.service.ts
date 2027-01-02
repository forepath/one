import type { SwarmActor } from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import type { SwarmVolumeDecisionDto, SwarmVolumeDto, SwarmVolumeMoveDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { busySwarm } from '../../utils/swarms/stack-checks.utils';
import { swarmVolumeServicesScript } from '../../utils/volumes/volume-scripts.utils';
import { ContainerSwarmManagerCommandsService } from '../stacks/container-swarm-manager-commands.service';
import { ContainerSwarmAccessService } from '../swarms/container-swarm-access.service';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';
import { ContainerSwarmLeaseService } from '../swarms/container-swarm-lease.service';
import { ContainerSwarmScheduleService } from '../swarms/container-swarm-schedule.service';

import { ContainerSwarmVolumeAnswersService } from './container-swarm-volume-answers.service';
import { ContainerSwarmVolumeMovesService } from './container-swarm-volume-moves.service';
import { ContainerSwarmVolumeQueriesService } from './container-swarm-volume-queries.service';
import { ContainerSwarmVolumeRemovalService } from './container-swarm-volume-removal.service';

/** What customers decide about the local data of their stacks. */
@Injectable()
export class ContainerSwarmVolumeActionsService {
  constructor(
    private readonly events: ContainerSwarmEventsService,
    private readonly schedule: ContainerSwarmScheduleService,
    private readonly lease: ContainerSwarmLeaseService,
    private readonly swarmAccess: ContainerSwarmAccessService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
    private readonly volumeAnswers: ContainerSwarmVolumeAnswersService,
    private readonly volumeMoves: ContainerSwarmVolumeMovesService,
    private readonly volumeRemoval: ContainerSwarmVolumeRemovalService,
    private readonly managerCommands: ContainerSwarmManagerCommandsService,
  ) {}

  async listVolumes(swarmId: string, actor: SwarmActor): Promise<SwarmVolumeDto[]> {
    return await this.volumeQueries.list(await this.swarmAccess.access(swarmId, actor));
  }

  async decideVolume(
    swarmId: string,
    volumeId: string,
    dto: SwarmVolumeDecisionDto,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const { key } = await this.volumeAnswers.decide(swarm, volumeId, dto);

    await this.events.requested(swarm, actor, 'volume', dto.action, volumeId, { volume: key });
    this.schedule.trigger(swarmId);

    return await this.volumeQueries.list(swarm);
  }

  /** The way to another server is a decision of its own: nothing else changes the pin of used data. */
  async moveVolume(
    swarmId: string,
    volumeId: string,
    dto: SwarmVolumeMoveDto,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    const swarm = await this.swarmAccess.changeable(swarmId, actor);
    const move = async (): Promise<ContainerSwarmVolumeEntity[]> => await this.volumeMoves.move(swarm, volumeId, dto);
    // A pass that still works on the earlier decision would write over the new one.
    const moved = (await this.volumeQueries.volume(swarm, volumeId)).decision
      ? await this.lease.exclusively(swarmId, move)
      : await move();

    if (!moved) throw busySwarm();

    for (const { id, key } of moved) {
      await this.events.requested(swarm, actor, 'volume', dto.data === 'current' ? 'move_cancel' : 'move', id, {
        volume: key,
        ...(dto.data === 'current' ? {} : { data: dto.data }),
        ...(dto.serverOff ? { serverOff: true } : {}),
      });
    }

    this.schedule.trigger(swarmId);

    return await this.volumeQueries.list(swarm);
  }

  /** Deletes data nobody uses, while no pass looks at the servers. Without `confirm` the answer shows what would go. */
  async deleteVolume(
    swarmId: string,
    volumeId: string,
    confirm: string | undefined,
    actor: SwarmActor,
  ): Promise<SwarmVolumeDto[]> {
    await this.swarmAccess.changeable(swarmId, actor);

    const volumes = await this.lease.exclusively(swarmId, async () => {
      const swarm = await this.swarmAccess.changeable(swarmId, actor);

      await this.volumeRemoval.deleteData(
        swarm,
        volumeId,
        confirm,
        !!actor.asAdmin,
        async (id) =>
          swarm.clusterId
            ? ((await this.managerCommands.onManager(swarm, swarmVolumeServicesScript(id))).stdout ?? '')
                .split('\n')
                .filter(Boolean)
            : [],
        ({ key }, node) =>
          this.events.requested(swarm, actor, 'volume', 'delete', volumeId, { volume: key, ...(node ? { node } : {}) }),
      );

      return await this.volumeQueries.list(swarm);
    });

    if (!volumes) throw busySwarm();

    this.schedule.trigger(swarmId);

    return volumes;
  }
}
