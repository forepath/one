import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  SWARM_VOLUME_IN_USE_CODE,
  SWARM_VOLUME_NOT_RESTORED_CODE,
  SWARM_VOLUME_OLDER_CODE,
  SWARM_VOLUME_SERVER_OFF_CODE,
} from '../../constants/container-swarm-volumes.constants';
import { ABANDONED_COPY } from '../../constants/swarm-volume-reasons.constants';
import type { SwarmRestoredVolumeDto, SwarmVolumeMoveDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmServer } from '../../types/swarms.types';
import { assertRestoreConfirmed, isoTime, mayMove, notReady } from '../../utils/volumes/volume-answers.utils';
import { begunOn } from '../../utils/volumes/volume-deletions.utils';
import { isJoined, serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { volumeGroups } from '../../utils/volumes/volume-placement.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

import { ContainerSwarmVolumeEffectsService } from './container-swarm-volume-effects.service';
import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeQueriesService } from './container-swarm-volume-queries.service';

/** Counters below only counted starts. */
const FIRST_RESTORE_TIME = 1_700_000_000;

/** Requests to move local data to another server. */
@Injectable()
export class ContainerSwarmVolumeMovesService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
    private readonly volumeEffects: ContainerSwarmVolumeEffectsService,
  ) {}

  /**
   * Another server for used data. Nothing is transferred: the volume was restored there (Backups), or shall start
   * empty. The old server has to be idle, or switched off as the customer confirms; that also ends what was decided for
   * the volume before and waits for this server. Not called while a pass runs.
   */
  async move(
    swarm: ContainerSwarmEntity,
    volumeId: string,
    dto: SwarmVolumeMoveDto,
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const row = await this.volumeQueries.volume(swarm, volumeId);

    if (row.perServer) throw new BadRequestException('Global services keep separate data on every server');

    // Nothing runs that could use it there, and both servers may stay silent for good.
    if (row.users.length === 0 && !row.placedAt) {
      throw notReady(`The volume ${row.key} never started and no service uses it: delete it`);
    }

    if (dto.data === 'current') return await this.cancelMove(swarm, row, dto.itemId);

    if (!mayMove(row)) throw notReady(`The volume ${row.key} has no data yet: choose the server in the stack`);

    if (row.itemId === dto.itemId && row.decision?.action !== 'move') {
      throw new BadRequestException('The volume is on this server already');
    }

    const group = (await this.volumeEffects.assertCanGo(swarm, row, dto.itemId, 'any')).filter(
      (volume) => mayMove(volume) && (volume.itemId !== dto.itemId || volume.decision),
    );
    const busy = group.find(
      ({ decision }) =>
        decision && decision.action !== 'move' && (decision.action === 'delete' || dto.serverOff !== true),
    );

    if (busy) throw notReady(`The volume ${busy.key} is being changed already`);

    const nodes = await this.nodes.listBySwarmIds([swarm.id]);
    const servers = await this.servers.mapByItemId(nodes);
    const target = servers.get(dto.itemId);
    const node = nodes.find(({ itemId }) => itemId === dto.itemId);

    if (!node || !isJoined(node) || !target) throw notReady(`The server ${serverLabel(target)} is not ready`);

    // The pin of all of them changes, and with it stops every service that uses one.
    for (const volume of group) await this.assertOldServer(volume, nodes, servers, dto.serverOff === true);

    const copies = await this.volumeRows.listCopies(group.map(({ id }) => id));
    const restored = new Map<string, SwarmRestoredVolumeDto>();

    if (dto.data === 'restored') {
      for (const volume of group) {
        const own = copies.filter(({ volumeId }) => volumeId === volume.id);

        restored.set(volume.id, await this.assertRestored(target, volume, own, dto.acceptOlder === true));
      }

      assertRestoreConfirmed([...restored.values()], dto.confirm);
    }

    for (const volume of group) {
      // Listed from here on, however the move ends; the same for what the replaced decision began.
      const begun = new Set([...begunOn(volume), ...(dto.data === 'restored' ? [dto.itemId] : [])]);
      const decided = await this.volumeRows.patchKept(volume.id, {
        state: 'moving',
        reason: null,
        candidates: [],
        decision: {
          action: 'move',
          itemId: dto.itemId,
          data: dto.data,
          serverOff: dto.serverOff === true,
          restoredAt: restored.get(volume.id)?.restoredAt ?? null,
          backupAt: restored.get(volume.id)?.backupAt ?? null,
        },
      });

      if (!decided) throw notReady(`Old data of the volume ${volume.key} is being deleted`);

      const own = copies.filter(({ volumeId }) => volumeId === volume.id);

      for (const itemId of begun) {
        if (volume.kind === 'volume' && !own.some((copy) => copy.itemId === itemId)) {
          await this.volumeRows.createCopy({ volumeId: volume.id, itemId });
        }
      }
    }

    return group;
  }

  /** Back to where the data still is, for all volumes that move together. */
  private async cancelMove(
    swarm: ContainerSwarmEntity,
    row: ContainerSwarmVolumeEntity,
    itemId: string,
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const { decision } = row;

    if (decision?.action !== 'move') throw notReady(`The volume ${row.key} is not being moved`);

    if (row.itemId !== itemId) throw new BadRequestException('The volume was not on this server');

    const group = (
      volumeGroups((await this.volumeRows.listBySwarmId(swarm.id)).filter(({ perServer }) => !perServer)).find(
        (entry) => entry.some(({ id }) => id === row.id),
      ) ?? [row]
    ).filter((volume) => volume.decision?.action === 'move' && volume.itemId === itemId);
    const copies = await this.volumeRows.listCopies(group.map(({ id }) => id));
    const old = new Map(copies.filter((copy) => copy.itemId === itemId).map((copy) => [copy.volumeId, copy]));
    const locked = group.find(({ id }) => old.get(id)?.state === 'retired');

    if (locked) {
      throw notReady(
        `The data of the volume ${locked.key} on the old server is locked already: restore it there from a backup, or choose another server`,
      );
    }

    const node = (await this.nodes.listBySwarmIds([swarm.id])).find((entry) => entry.itemId === itemId);
    const server = node ? (await this.servers.mapByItemId([node])).get(itemId) : undefined;

    for (const volume of group) {
      const { id } = volume;
      const inspection = server ? await this.volumeHosts.inspect(server, id) : null;
      const known = old.get(id)?.count ?? 0;

      await this.leaveTargets(
        volume,
        copies.filter(({ volumeId }) => volumeId === id),
      );
      await this.volumeRows.patch(id, {
        state: 'waiting',
        reason: null,
        // The move may have locked the data already. It is only opened again if nothing older took its place.
        decision: inspection && inspection.count >= known ? { action: 'accept', itemIds: [itemId] } : null,
      });
    }

    return group;
  }

  /** What was restored for a move that is over stays as an old copy, which can be deleted. */
  private async leaveTargets(
    row: ContainerSwarmVolumeEntity,
    copies: readonly ContainerSwarmVolumeCopyEntity[],
  ): Promise<void> {
    for (const { id } of copies.filter(({ itemId, state }) => state === 'creating' && itemId !== row.itemId)) {
      await this.volumeRows.patchCopy(id, ABANDONED_COPY);
    }

    // A move from before its target was noted.
    for (const itemId of row.kind === 'volume' ? begunOn(row) : []) {
      if (itemId === row.itemId || copies.some((copy) => copy.itemId === itemId)) continue;

      await this.volumeRows.createCopy({ volumeId: row.id, itemId, ...ABANDONED_COPY });
    }
  }

  private async assertOldServer(
    row: ContainerSwarmVolumeEntity,
    nodes: readonly ContainerSwarmNodeEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
    confirmedOff: boolean,
  ): Promise<void> {
    const old = nodes.find(({ itemId }) => itemId === row.itemId);
    const server = old ? servers.get(old.itemId) : undefined;
    const inspection = server ? await this.volumeHosts.inspect(server, row.id) : null;

    if (inspection && inspection.users > 0 && old?.state === 'ready') {
      throw new ConflictException({
        message: `The volume ${row.key} is in use on the server ${row.serverName}: scale its services to 0 first`,
        code: SWARM_VOLUME_IN_USE_CODE,
      });
    }

    // It answers Decabill but not the swarm: its container is stopped before the pin changes.
    if (inspection || confirmedOff) return;

    throw new ConflictException({
      message: `The server ${row.serverName} does not answer and may still write to its data: switch it off and confirm that`,
      code: SWARM_VOLUME_SERVER_OFF_CODE,
    });
  }

  /**
   * The data on the target has to come from a restore. A directory the volume moved away from has data too, but old one:
   * only a restore raises its counter. Paths of the customer may be filled by hand: then it is a question.
   */
  private async assertRestored(
    server: SwarmServer,
    row: ContainerSwarmVolumeEntity,
    copies: readonly ContainerSwarmVolumeCopyEntity[],
    acceptOlder: boolean,
  ): Promise<SwarmRestoredVolumeDto> {
    const { id, key, kind } = row;
    const here = copies.find(
      ({ itemId, state }) => itemId === server.item.id && state !== 'creating' && state !== 'deleting',
    );
    const known = Math.max(0, ...copies.filter((copy) => copy !== here).map(({ count }) => count));

    if (kind === 'plugin') return { id, key, restoredAt: null, backupAt: null };

    if (here?.state === 'retired' && !here.held) {
      throw notReady(
        `The old data of the volume ${key} on the server ${serverLabel(server)} is not locked yet: try again later`,
      );
    }

    const inspection = await this.volumeHosts.inspect(server, id);
    const isPath = kind !== 'volume';
    const filled = isPath
      ? ((await this.volumeHosts.search(server, [row], [])) ?? []).length > 0
      : inspection?.data === 'filled';
    const untouched = !!here && (inspection?.count ?? 0) <= here.count;

    if (!inspection || !filled || (untouched && !isPath)) {
      throw new ConflictException({
        message: `The volume ${key} is not on the server ${serverLabel(server)}: restore it there from a backup first`,
        code: SWARM_VOLUME_NOT_RESTORED_CODE,
      });
    }

    if ((untouched || (!isPath && inspection.count < known)) && !acceptOlder) {
      throw new ConflictException({
        message: `The data of the volume ${key} on the server ${serverLabel(server)} is older than the last known state`,
        code: SWARM_VOLUME_OLDER_CODE,
      });
    }

    // Without a note of the restore, its counter still tells when it was.
    const at = inspection.restored?.at ?? (inspection.count >= FIRST_RESTORE_TIME ? inspection.count : null);

    return { id, key, restoredAt: isoTime(at), backupAt: isoTime(inspection.restored?.backupAt ?? null) };
  }
}
