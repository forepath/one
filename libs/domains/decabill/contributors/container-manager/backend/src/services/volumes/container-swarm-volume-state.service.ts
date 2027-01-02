import { Injectable } from '@nestjs/common';

import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmVolumeCopyPatch, SwarmVolumePatch } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { foundData, uncheckedServers } from '../../utils/volumes/found-data.utils';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';

/** State of volumes and their copies, and the questions about them. */
@Injectable()
export class ContainerSwarmVolumeStateService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly events: ContainerSwarmEventsService,
  ) {}

  /** Saves a change when it is one; the entity follows. */
  /**
   * What a search found, while the customer may have answered the question before it. An answer that does not know all of
   * it is not kept: it would start without data nobody was shown. False: the answer counts, and nothing was changed.
   */
  async askCustomer(
    row: ContainerSwarmVolumeEntity,
    patch: SwarmVolumePatch & Pick<ContainerSwarmVolumeEntity, 'candidates'>,
  ): Promise<boolean> {
    if (await this.volumeRows.patchUndecided(row.id, patch)) {
      Object.assign(row, patch);

      return true;
    }

    const now = (await this.volumeRows.listBySwarmId(row.swarmId)).find(({ id }) => id === row.id);
    const { decision } = now ?? {};

    if (!now || (decision?.action !== 'start_empty' && decision?.action !== 'take_over')) return false;

    const unchecked = uncheckedServers(patch.candidates);
    const known = foundData(now.candidates);
    const covered =
      unchecked.every(({ itemId }) => decision.unchecked?.includes(itemId)) &&
      foundData(patch.candidates).every(({ itemId, source }) =>
        known.some((entry) => entry.itemId === itemId && entry.source === source),
      );

    if (covered) return false;

    await this.patch(row, { ...patch, decision: null });

    return true;
  }

  async patch(row: ContainerSwarmVolumeEntity, patch: SwarmVolumePatch): Promise<void> {
    await this.volumeRows.patch(row.id, patch);
    Object.assign(row, patch);
  }

  async patchCopy(copy: ContainerSwarmVolumeCopyEntity, patch: SwarmVolumeCopyPatch): Promise<void> {
    const differs = Object.entries(patch).some(
      ([key, value]) => key !== 'seenAt' && copy[key as keyof SwarmVolumeCopyPatch] !== value,
    );

    // A new date alone is not worth a write with every pass.
    if (!differs && copy.seenAt && Date.now() - copy.seenAt.getTime() < 60 * 60_000) return;

    await this.volumeRows.patchCopy(copy.id, patch);
    Object.assign(copy, patch);
  }

  async happened(
    pass: SwarmPass,
    row: ContainerSwarmVolumeEntity,
    kind: string,
    itemId: string | null,
    error: string | null = null,
  ): Promise<void> {
    const server = itemId ? pass.servers.get(itemId) : null;

    await this.events.happened(
      pass.swarm,
      kind,
      {
        volume: row.key,
        ...(row.stackName ? { stack: row.stackName } : {}),
        node: server ? serverLabel(server) : (row.serverName ?? ''),
      },
      error,
    );
  }
}
