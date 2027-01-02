import type { SwarmActor } from '@decabill/container-manager-api';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { SWARM_RECOVERY_REFUSED_CODE } from '../../constants/container-swarm.constants';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmsRepository } from '../../repositories/container-swarms.repository';
import { recovering, requireUser } from '../../utils/swarms/swarm-requests.utils';

/** Which swarms a request may use and change. */
@Injectable()
export class ContainerSwarmAccessService {
  constructor(private readonly swarms: ContainerSwarmsRepository) {}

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

  async recoverable(id: string, actor: SwarmActor): Promise<ContainerSwarmEntity> {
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
}
