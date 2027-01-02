import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  SWARM_LOCAL_DATA_CODE,
  SWARM_VOLUME_NOT_READY_CODE,
  SWARM_VOLUME_PLACEMENT_CODE,
  SWARM_VOLUME_REPLICAS_CODE,
} from '../../constants/container-swarm-volumes.constants';
import type { SwarmAffectedVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import { isSystemPath } from '../../utils/compose/compose-paths.utils';
import { storageProblemText } from '../../utils/compose/compose-storage.utils';
import { serviceStorage, volumeIdOfPath } from '../../utils/volumes/service-storage.utils';
import { confirmation, serviceNames } from '../../utils/volumes/volume-answers.utils';
import { brokenConstraint, matchesConstraint, rulesOf, volumeGroups } from '../../utils/volumes/volume-placement.utils';

/** Which services with local data a change would stop, and whether somebody has confirmed that. */
@Injectable()
export class ContainerSwarmVolumeEffectsService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
  ) {}

  /** Volumes whose services stop when a server is drained, leaves, or (without `nodes`) the swarm is dissolved. */
  async affected(
    swarm: ContainerSwarmEntity,
    nodes?: readonly ContainerSwarmNodeEntity[],
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const rows = (await this.volumeRows.listBySwarmId(swarm.id)).filter(({ placedAt }) => placedAt);

    if (!nodes) return rows;

    const ids = new Set(nodes.map(({ itemId }) => itemId));
    const copies = await this.volumeRows.listCopies(rows.filter(({ perServer }) => perServer).map(({ id }) => id));

    return rows.filter(
      ({ id, itemId, perServer }) =>
        (itemId && ids.has(itemId)) ||
        (perServer &&
          copies.some(
            (copy) =>
              copy.volumeId === id && ids.has(copy.itemId) && copy.state !== 'retired' && copy.state !== 'deleting',
          )),
    );
  }

  /** Volumes whose services may no longer run on their server once it has another role. */
  async affectedByRole(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    role: ContainerSwarmNodeEntity['role'],
  ): Promise<ContainerSwarmVolumeEntity[]> {
    return (await this.affected(swarm, [node])).filter(({ users }) =>
      rulesOf(users).some(
        (rule) =>
          matchesConstraint(rule, node) !== false &&
          matchesConstraint(rule, {
            ...node,
            role,
          }) === false,
      ),
    );
  }

  /**
   * `confirm`: from the answer that listed the volumes. When others are affected by now, they are listed again. It only
   * counts for the same `change`, described with everything that decides what it does.
   */
  assertConfirmed(
    rows: readonly ContainerSwarmVolumeEntity[],
    confirm: string | undefined,
    change: readonly unknown[],
  ): void {
    const expected = confirmation([JSON.stringify(change), ...rows.map(({ id }) => id)]);

    if (rows.length === 0 || confirm === expected) return;

    throw new ConflictException({
      message: `Services with local data are affected: ${rows.length} volumes. Confirm to go on`,
      code: SWARM_LOCAL_DATA_CODE,
      confirm: expected,
      volumes: rows.map(
        ({ id, stackName, key, users, serverName }): SwarmAffectedVolumeDto => ({
          id,
          stack: stackName || null,
          key,
          services: serviceNames(users),
          serverName,
        }),
      ),
    });
  }

  /** Before a service is scaled or restarted, whoever deployed it. `spec`: as Docker describes it. */
  async assertServiceChange(swarm: ContainerSwarmEntity, spec: unknown, replicas: number | null): Promise<void> {
    if (replicas === 0) return;

    const { name, volumeIds, open } = serviceStorage(spec, isSystemPath, volumeIdOfPath);

    if (volumeIds.length === 0 && !open) return;

    if (replicas !== null && replicas > 1) {
      throw new ConflictException({
        message: storageProblemText({ code: 'replicas', service: name, value: String(replicas) }),
        code: SWARM_VOLUME_REPLICAS_CODE,
      });
    }

    if (open) {
      throw new ConflictException({
        message: `The service ${name} keeps local data that is not protected: deploy it as a stack`,
        code: SWARM_VOLUME_NOT_READY_CODE,
      });
    }

    const rows = await this.volumeRows.listBySwarmId(swarm.id);
    const blocked = volumeIds.map((id) => rows.find((row) => row.id === id)).find((row) => row?.state !== 'ready');

    if (blocked !== undefined || volumeIds.some((id) => !rows.some((row) => row.id === id))) {
      throw new ConflictException({
        message: blocked
          ? `The volume ${blocked.key} of the service ${name} is not ready`
          : `The volume of the service ${name} is not known any more`,
        code: SWARM_VOLUME_NOT_READY_CODE,
      });
    }
  }

  /** The volumes that have to be on the same server, if all of them can go there. */
  async assertCanGo(
    swarm: ContainerSwarmEntity,
    row: ContainerSwarmVolumeEntity,
    itemId: string,
    fixed: 'placed' | 'any',
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const rows = await this.volumeRows.listBySwarmId(swarm.id);
    const node = (await this.nodes.listBySwarmIds([swarm.id])).find((entry) => entry.itemId === itemId);

    if (!node || node.state === 'leaving') throw new BadRequestException('The server is not part of the swarm');

    const group = volumeGroups(rows.filter(({ perServer }) => !perServer)).find((entry) =>
      entry.some(({ id }) => id === row.id),
    ) ?? [row];
    const broken = brokenConstraint(rulesOf(group.flatMap(({ users }) => users)), node);

    if (broken) {
      throw new ConflictException({
        message: `The placement rule "${broken}" of a service excludes this server`,
        code: SWARM_VOLUME_PLACEMENT_CODE,
      });
    }

    const elsewhere = group.find((entry) => entry.id !== row.id && entry.placedAt && entry.itemId !== itemId);

    if (fixed === 'placed' && elsewhere) {
      throw new ConflictException({
        message: `The volume ${elsewhere.key} of the same service is on the server ${elsewhere.serverName}`,
        code: SWARM_VOLUME_PLACEMENT_CODE,
      });
    }

    return group;
  }
}
