import { Injectable, NotFoundException } from '@nestjs/common';

import type { SwarmVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmServer } from '../../types/swarms.types';
import { toVolumeDto } from '../../utils/volumes/volume-dtos.utils';
import { volumeWaitText } from '../../utils/volumes/volume-placement.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

/** Local data of a swarm as people see it. */
@Injectable()
export class ContainerSwarmVolumeQueriesService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
  ) {}

  /** Stacks that were deployed, but have a service that cannot start now: what the first of its volumes waits for. */
  async waitingStacks(swarmId: string): Promise<Map<string, string>> {
    const waiting = new Map<string, string>();

    for (const row of await this.volumeRows.listBySwarmId(swarmId)) {
      const text = volumeWaitText(row);

      for (const { stack } of text ? row.users : []) if (!waiting.has(stack)) waiting.set(stack, text as string);
    }

    return waiting;
  }

  async list(swarm: ContainerSwarmEntity, stack?: string): Promise<SwarmVolumeDto[]> {
    const rows = (await this.volumeRows.listBySwarmId(swarm.id)).filter(
      ({ users }) => !stack || users.some((user) => user.stack === stack),
    );
    const copies = await this.volumeRows.listCopies(rows.map(({ id }) => id));
    const nodes = await this.nodes.listBySwarmIds([swarm.id]);
    const servers = copies.some(({ itemId }) => nodes.some((node) => node.itemId === itemId))
      ? await this.servers.mapByItemId(nodes)
      : new Map<string, SwarmServer>();

    return rows.map((row) => toVolumeDto(row, copies, servers, nodes));
  }

  async volume(swarm: ContainerSwarmEntity, volumeId: string): Promise<ContainerSwarmVolumeEntity> {
    const row = await this.volumeRows.findByIdAndSwarmId(volumeId, swarm.id);

    if (!row) throw new NotFoundException('Volume not found');

    return row;
  }
}
