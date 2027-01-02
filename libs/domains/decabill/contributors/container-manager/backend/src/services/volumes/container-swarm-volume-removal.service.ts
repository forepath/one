import { ConflictException, Injectable } from '@nestjs/common';

import { SWARM_VOLUME_DELETE_CODE } from '../../constants/container-swarm-volumes.constants';
import type { SwarmDeletedVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { DeletedCopy, VolumeDeletion } from '../../types/swarm-volumes.types';
import type { SwarmServer } from '../../types/swarms.types';
import { confirmation, serviceNames } from '../../utils/volumes/volume-answers.utils';
import { begunCopies, keptReasonOf, notDeleted } from '../../utils/volumes/volume-deletions.utils';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { volumeDirectory } from '../../utils/volumes/volume-names.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeQueriesService } from './container-swarm-volume-queries.service';

/** Deletes local data that nobody uses any more. */
@Injectable()
export class ContainerSwarmVolumeRemovalService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
  ) {}

  /**
   * Deletes the data of a volume nobody uses, or the old copies of one that moved away. Only called while no pass runs.
   * `confirm`: from the answer that showed what goes. `servicesOf`: services Docker has with the volume, whoever
   * deployed them. `suspended`: also on servers of suspended services. `deleted`: called for every server whose data is gone, also when a later one fails.
   */
  async deleteData(
    swarm: ContainerSwarmEntity,
    volumeId: string,
    confirm: string | undefined,
    suspended: boolean,
    servicesOf: (volumeId: string) => Promise<string[]>,
    deleted: (row: ContainerSwarmVolumeEntity, serverName: string | null) => Promise<void>,
  ): Promise<void> {
    const row = await this.volumeQueries.volume(swarm, volumeId);
    const entry = row.users.length === 0;
    // Never in use: what is on the servers is at most a copy of data that stays where it was found.
    const unborn = entry && !row.placedAt;
    const all = await this.volumeRows.listCopies([row.id]);
    const copies: DeletedCopy[] = all
      .filter(({ itemId, state }) => state !== 'deleting' && (entry || (state === 'retired' && itemId !== row.itemId)))
      // What a failure leaves behind is the latest data.
      .sort((a, b) => Number(a.itemId === row.itemId) - Number(b.itemId === row.itemId));

    if (row.reason === 'deleting' || (copies.length === 0 && all.some(({ state }) => state === 'deleting'))) {
      throw notDeleted(row, 'deleting');
    }

    if (
      !unborn &&
      ((row.decision && row.decision.action !== 'delete') || row.state === 'moving' || row.state === 'copying')
    ) {
      throw notDeleted(row, 'changing');
    }

    if (!entry && copies.length === 0) throw notDeleted(row, 'in_use', serviceNames(row.users)[0]);

    // What is left on the old server may be all there is.
    if (!entry && row.state !== 'ready') throw notDeleted(row, 'last_copy');

    if (unborn) copies.push(...begunCopies(row, all));

    const [service] = entry ? await servicesOf(row.id) : [];

    if (service) throw notDeleted(row, 'in_use', service);

    // Also those that left the swarm meanwhile. Volumes of other drivers have nothing on them.
    const servers = new Map(
      copies.length > 0 && row.kind !== 'plugin'
        ? (await this.servers.listByUser(swarm.userId)).map((server) => [server.item.id, server])
        : [],
    );
    const gone = await this.servers.listDeleted(
      swarm.userId,
      copies.map(({ itemId }) => itemId).filter((itemId) => !servers.has(itemId)),
    );
    const work = async (copy: DeletedCopy, remove: boolean): Promise<VolumeDeletion> => {
      // The data went with the server.
      if (row.kind === 'plugin' || gone.has(copy.itemId)) return { lastUsedAt: null };

      const server = servers.get(copy.itemId);
      const result = server
        ? await this.volumeHosts.delete(server, row.id, remove)
        : { kept: 'unreachable' as const, user: null };

      if ('kept' in result) {
        const label = server ? serverLabel(server) : row.serverName;

        // It answered a moment ago: the data may be gone already.
        throw notDeleted(
          row,
          remove && result.kept === 'unreachable' ? 'unconfirmed' : result.kept,
          result.user,
          label,
        );
      }

      return result;
    };
    const isClosed = ({ itemId }: DeletedCopy): boolean =>
      !suspended && !!servers.get(itemId)?.missing.includes('suspended');
    const closed = unborn ? undefined : servers.get(copies.find(isClosed)?.itemId ?? '');

    if (closed) throw notDeleted(row, 'suspended', null, serverLabel(closed));

    const shown: SwarmDeletedVolumeDto = {
      id: row.id,
      key: row.key,
      kind: row.kind,
      path: row.path,
      entry,
      copies: [],
      skipped: [],
      directory: volumeDirectory(row.id),
    };
    const targets: DeletedCopy[] = [];
    const nameOf = ({ itemId }: DeletedCopy): string | null =>
      servers.has(itemId) ? serverLabel(servers.get(itemId)) : itemId === row.itemId ? row.serverName : null;
    // Its server may never be back, and nothing of the customer is only there. Folders of the customer stay anyway.
    const skip = (copy: DeletedCopy): void => {
      if (row.kind === 'volume') shown.skipped.push({ itemId: copy.itemId, serverName: nameOf(copy) });
    };

    for (const copy of copies) {
      let lastUsedAt: string | null;

      try {
        if (unborn && isClosed(copy)) {
          skip(copy);
          continue;
        }

        lastUsedAt = (await work(copy, false)).lastUsedAt?.toISOString() ?? null;
      } catch (error: unknown) {
        if (unborn && keptReasonOf(error) === 'unreachable') {
          skip(copy);
          continue;
        }

        throw error;
      }

      targets.push(copy);
      shown.copies.push({
        itemId: copy.itemId,
        serverName: nameOf(copy),
        state: copy.state,
        lastUsedAt,
        serverGone: gone.has(copy.itemId),
      });
    }

    // Asked now, in both requests: what the last pass saw may be gone, and the old copy all there is.
    if (!entry && !(await this.isUsable(row, all, servers))) throw notDeleted(row, 'last_copy', null, row.serverName);

    const expected = confirmation([
      JSON.stringify([row.id, row.stackName, row.key, entry]),
      ...shown.copies.map((copy) => JSON.stringify([copy.itemId, copy.state, copy.lastUsedAt, copy.serverGone])),
      ...shown.skipped.map(({ itemId }) => JSON.stringify(['skipped', itemId])),
    ]);

    if (confirm !== expected) {
      throw new ConflictException({
        message: `The data of the volume ${row.key} would be deleted for good. Confirm to go on`,
        code: SWARM_VOLUME_DELETE_CODE,
        confirm: expected,
        volumes: [shown],
      });
    }

    if (!(await this.volumeRows.claimDeletion(row.id, entry))) throw notDeleted(row, 'changing');

    let open = all.some(({ state }) => state === 'deleting');
    let finishes = false;
    const before = unborn && row.decision?.action !== 'delete' ? row.decision : null;

    try {
      for (const copy of targets) {
        // Known before anything is deleted: whatever is interrupted now is found again.
        const copyId = copy.id ?? (await this.volumeRows.createCopy({ volumeId: row.id, itemId: copy.itemId })).id;
        const { deleting } = await work(copy, true).catch(async (error: unknown) => {
          if (!copy.id) await this.volumeRows.deleteCopy(copyId);

          throw error;
        });

        // A large folder: the passes look after it, and end the entry.
        if (deleting) await this.volumeRows.patchCopy(copyId, { state: 'deleting' });
        else await this.volumeRows.deleteCopy(copyId);

        open ||= !!deleting;
        await deleted(row, shown.copies.find(({ itemId }) => itemId === copy.itemId)?.serverName ?? null);
      }

      finishes = entry && open;

      if (entry && !open) await this.volumeRows.delete(row.id);
    } finally {
      await this.volumeRows.patch(row.id, finishes ? { state: 'waiting', reason: 'deleting' } : { decision: before });
    }

    if (targets.length === 0) await deleted(row, null);
  }

  /** Whether the server with the data in use answers and has it, as good as Decabill knows it. */
  private async isUsable(
    row: ContainerSwarmVolumeEntity,
    copies: readonly ContainerSwarmVolumeCopyEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
  ): Promise<boolean> {
    if (row.kind === 'plugin') return true;

    const copy = copies.find(({ itemId }) => itemId === row.itemId);
    const server = copy && servers.get(copy.itemId);

    if (!server) return false;

    const status = await this.volumeHosts.status(server);
    const seen = status instanceof Map ? status.get(row.id) : undefined;

    if (!seen || !['ready', 'running'].includes(seen.state) || seen.held || seen.count < copy.count) return false;

    return (await this.volumeHosts.inspect(server, row.id))?.data === 'filled';
  }
}
