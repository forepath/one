import type { NodeExecResult } from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Injectable } from '@nestjs/common';

import { SWARM_NOT_RUNNING_CODE } from '../../constants/container-swarm.constants';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmManagersService } from '../swarms/container-swarm-managers.service';

/** Commands on a manager whose errors customers see. */
@Injectable()
export class ContainerSwarmManagerCommandsService {
  constructor(private readonly managers: ContainerSwarmManagersService) {}

  async onManager(
    swarm: ContainerSwarmEntity,
    script: string,
    options: { sensitive?: boolean } = {},
  ): Promise<Pick<NodeExecResult, 'code' | 'stdout' | 'stderr'>> {
    const result = swarm.clusterId ? await this.managers.onManager(swarm.id, script, options) : null;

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
