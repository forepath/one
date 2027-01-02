import { Injectable } from '@nestjs/common';

import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass, SwarmServer } from '../../types/swarms.types';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeStateService } from './container-swarm-volume-state.service';

/** While a large folder is deleted. */
const DELETION_LOOK_MS = 30_000;

/** Finishes deletions that were interrupted. */
@Injectable()
export class ContainerSwarmVolumeDeletionsService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
  ) {}

  /** Large folders are deleted in the background: the entry ends once a server confirmed that nothing is left. */
  async finishDeletions(pass: SwarmPass, view: SwarmVolumesView): Promise<number | null> {
    const open = view.copies.filter(({ state }) => state === 'deleting');
    const absent = open.some(({ itemId }) => !pass.servers.get(itemId));
    // Also on servers that left the swarm.
    const servers = new Map([
      ...(absent ? await this.servers.listByUser(pass.swarm.userId) : []).map((server): [string, SwarmServer] => [
        server.item.id,
        server,
      ]),
      ...pass.servers,
    ]);
    const gone = await this.servers.listDeleted(
      pass.swarm.userId,
      open.map(({ itemId }) => itemId).filter((itemId) => !servers.get(itemId)),
    );
    let next: number | null = null;

    for (const copy of open) {
      const row = view.rows.find(({ id }) => id === copy.volumeId);
      const server = servers.get(copy.itemId);
      const state = gone.has(copy.itemId)
        ? 'done'
        : server
          ? await this.volumeHosts.deletion(server, copy.volumeId)
          : null;

      if (!row || !state || state === 'unreachable') continue;

      if (state === 'deleting') {
        next = DELETION_LOOK_MS;
      } else if (state === 'done') {
        await this.volumeRows.deleteCopy(copy.id);
        view.copies.splice(view.copies.indexOf(copy), 1);
        await this.volumeState.happened(pass, row, 'volume.deleted', copy.itemId);
      } else {
        // Shown as it is on the server from now on; deleting it can be asked for again.
        await this.volumeState.patchCopy(copy, {
          state: !row.placedAt ? 'creating' : copy.itemId === row.itemId || row.perServer ? 'ready' : 'retired',
        });

        // What else was decided meanwhile, like a move, goes on.
        if (row.decision?.action === 'delete') await this.volumeState.patch(row, { decision: null, reason: null });

        await this.volumeState.happened(
          pass,
          row,
          'volume.deleted',
          copy.itemId,
          'The server could not delete all of it',
        );
      }
    }

    for (const row of view.rows.filter(({ decision }) => decision?.action === 'delete')) {
      const left = view.copies.filter(({ volumeId }) => volumeId === row.id);

      if (left.some(({ state }) => state === 'deleting')) continue;

      if (left.length > 0 || row.users.length > 0) {
        // Interrupted: while a request deletes something, there is no pass.
        await this.volumeState.patch(row, { decision: null });
      } else {
        await this.volumeRows.delete(row.id);
        view.rows.splice(view.rows.indexOf(row), 1);
      }
    }

    return next;
  }
}
