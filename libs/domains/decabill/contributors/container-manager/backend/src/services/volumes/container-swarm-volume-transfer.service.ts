import { Injectable } from '@nestjs/common';

import type { SwarmVolumeReason } from '../../constants/container-swarm-volumes.constants';
import { ABANDONED_COPY } from '../../constants/swarm-volume-reasons.constants';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { HostFailure, SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { foundData } from '../../utils/volumes/found-data.utils';
import { copyOf, dateOf, highest } from '../../utils/volumes/volume-copies.utils';
import { joinedServers, serverLabel } from '../../utils/volumes/volume-hosts.utils';

import { ContainerSwarmVolumeCopiesService } from './container-swarm-volume-copies.service';
import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumePinsService } from './container-swarm-volume-pins.service';
import { ContainerSwarmVolumePlacementService } from './container-swarm-volume-placement.service';
import { ContainerSwarmVolumeStateService } from './container-swarm-volume-state.service';

/** While data is copied, or an old container still stops. */
const FOLLOW_UP_MS = 5_000;

/** Takes over earlier data and moves data between servers. */
@Injectable()
export class ContainerSwarmVolumeTransferService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
    private readonly volumePlacement: ContainerSwarmVolumePlacementService,
    private readonly pins: ContainerSwarmVolumePinsService,
    private readonly copies: ContainerSwarmVolumeCopiesService,
  ) {}

  async takeOver(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    decision: Extract<ContainerSwarmVolumeEntity['decision'], { action: 'take_over' }>,
  ): Promise<number | null> {
    const targets = row.perServer ? foundData(row.candidates) : [decision];
    let waiting = false;

    for (const { itemId, source } of targets) {
      const target = joinedServers(pass).find(({ node }) => node.itemId === itemId);

      if (!target) {
        waiting = true;
        continue;
      }

      if (copyOf(view, row, itemId)?.state === 'ready') continue;

      const state = await this.volumeHosts.copyState(target.server, row, source);
      let failure: HostFailure | null = null;

      // Global services: every server is searched before the service starts there.
      if (
        !row.perServer &&
        (state === 'none' || state === 'done') &&
        (await this.volumePlacement.foundSince(pass, view, row))
      ) {
        return null;
      }

      if (state === 'done') {
        failure = await this.volumePlacement.place(pass, view, row, target.node);
      } else {
        waiting = true;

        if (state === 'failed') {
          failure = { reason: 'copy_failed', unreachable: false, error: 'The data could not be copied' };
        } else if (state === 'none') {
          failure = await this.volumeHosts.startCopy(target.server, row, source);
        }
      }

      if (failure && !failure.unreachable) {
        await this.volumeState.patch(row, { state: 'failed', reason: failure.reason, decision: null });
        await this.volumeState.happened(pass, row, 'volume.taken_over', itemId, failure.error);

        return null;
      }

      if (failure) waiting = true;
    }

    if (waiting) {
      if (row.state !== 'copying') await this.volumeState.patch(row, { state: 'copying', reason: null });

      return FOLLOW_UP_MS;
    }

    await this.volumeState.patch(row, {
      decision: null,
      candidates: [],
      state: 'ready',
      reason: null,
      placedAt: row.placedAt ?? new Date(),
    });
    await this.volumeState.happened(pass, row, 'volume.taken_over', decision.itemId);

    return null;
  }

  /**
   * To another server: the pin goes first (which stops the containers), then the old directory is locked for good, then
   * the new one is opened. Interrupted anywhere, the service stays down.
   */
  async move(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    decision: Extract<ContainerSwarmVolumeEntity['decision'], { action: 'move' }>,
  ): Promise<number | null> {
    const target = joinedServers(pass).find(({ node }) => node.itemId === decision.itemId);
    const wait = async (reason: SwarmVolumeReason | null): Promise<number> => {
      if (row.state !== 'moving' || row.reason !== reason)
        await this.volumeState.patch(row, { state: 'moving', reason });

      return FOLLOW_UP_MS;
    };

    if (!target) return await wait('server_down').then(() => null);

    for (const node of pass.nodes.filter(({ itemId }) => itemId !== decision.itemId)) {
      if (!(await this.pins.label(pass, view, node, [], [row.id]))) return await wait(null);
    }

    const others = view.copies.filter(({ volumeId, itemId }) => volumeId === row.id && itemId !== decision.itemId);

    for (const copy of others.filter(({ state }) => state === 'creating'))
      await this.volumeState.patchCopy(copy, ABANDONED_COPY);

    for (const copy of others.filter(({ state, held }) => state !== 'deleting' && (state !== 'retired' || !held))) {
      const server = pass.servers.get(copy.itemId);
      const result = server ? await this.copies.retire(server, copy, row) : 'open';

      if (result === 'idle') continue;

      if (result === 'in_use') return await wait('still_in_use');

      if (decision.serverOff) {
        // Locked as soon as it is back.
        await this.volumeState.patchCopy(copy, { state: 'retired', held: false });
      } else {
        // It does not answer any more, and nobody said that it is off: its container may still run.
        return await wait('still_in_use').then(() => null);
      }
    }

    const count = highest(view, row);
    const restored = decision.data === 'restored';
    let copy = copyOf(view, row, decision.itemId);

    // Known before anything is on the server.
    if (!copy) {
      copy = await this.volumeRows.createCopy({ volumeId: row.id, itemId: decision.itemId });
      view.copies.push(copy);
    }

    // The directory of a managed volume was restored there; paths of the customer only get their link.
    const created =
      restored && row.kind === 'volume'
        ? count
        : await this.volumeHosts.create(target.server, row, { startEmpty: true, fresh: !restored, count: count + 1 });
    const accepted =
      restored && typeof created === 'number' ? await this.volumeHosts.accept(target.server, row, count) : created;

    if (typeof accepted !== 'number') return await wait(accepted.reason).then(() => null);

    await this.volumeState.patchCopy(copy, {
      state: 'ready',
      count: Math.max(count, accepted),
      used: restored,
      held: false,
      restoredAt: restored ? dateOf(decision.restoredAt) : null,
      backupAt: restored ? dateOf(decision.backupAt) : null,
      seenAt: new Date(),
    });
    await this.volumeState.patch(row, {
      decision: null,
      itemId: decision.itemId,
      serverName: serverLabel(target.server),
      state: 'ready',
      reason: null,
      placedAt: row.placedAt ?? new Date(),
    });
    await this.volumeState.happened(pass, row, 'volume.moved', decision.itemId);

    // Asked again in the next pass, which also sets the pin.
    return 0;
  }
}
