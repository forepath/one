import { Injectable } from '@nestjs/common';

import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass, SwarmServer } from '../../types/swarms.types';
import { restoreOf } from '../../utils/volumes/volume-copies.utils';

import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeStateService } from './container-swarm-volume-state.service';

/** Locks copies that are older than the data in use. */
@Injectable()
export class ContainerSwarmVolumeCopiesService {
  constructor(
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
  ) {}

  /** Compares one directory with what was known about it. */
  async compare(pass: SwarmPass, view: SwarmVolumesView, copy: ContainerSwarmVolumeCopyEntity): Promise<void> {
    const row = view.rows.find(({ id }) => id === copy.volumeId);
    const status = view.status.get(copy.itemId);
    const server = pass.servers.get(copy.itemId);

    if (!row || !server || !(status instanceof Map) || row.kind === 'plugin') return;

    if (copy.state === 'creating' || copy.state === 'deleting') return;

    const seen = status.get(copy.volumeId);

    // Moved away: whatever comes back with the server stays locked.
    if (copy.state === 'retired') {
      if (seen && !(seen.held && copy.held)) await this.retire(server, copy, row);

      return;
    }

    if (!seen || seen.state === 'missing' || seen.state === 'empty') {
      if (copy.state !== 'missing') await this.volumeState.patchCopy(copy, { state: 'missing' });

      return;
    }

    if (seen.state === 'restoring') return;

    if (seen.count < copy.count || seen.held || copy.state === 'outdated') {
      await (seen.held
        ? this.volumeState.patchCopy(copy, { state: 'outdated', held: true, seenAt: new Date() })
        : this.lock(pass, copy, row));

      return;
    }

    await this.volumeState.patchCopy(copy, {
      state: 'ready',
      count: seen.count,
      used: seen.used,
      held: false,
      ...restoreOf(copy, seen),
      seenAt: new Date(),
    });
  }

  /**
   * Locks the copy a volume moved away from. `idle`: nothing uses it any more. Its counter is final then: whatever is
   * higher later was written by a restore.
   */
  async retire(
    server: SwarmServer,
    copy: ContainerSwarmVolumeCopyEntity,
    row: ContainerSwarmVolumeEntity,
  ): Promise<'open' | 'in_use' | 'idle'> {
    const locked = !(await this.volumeHosts.hold(server, row));
    const inspection = locked ? await this.volumeHosts.inspect(server, row.id) : null;
    const idle = inspection?.users === 0;

    if (idle || copy.state === 'retired') {
      await this.volumeState.patchCopy(copy, {
        state: 'retired',
        held: idle,
        ...(inspection ? { count: Math.max(copy.count, inspection.count) } : {}),
        seenAt: new Date(),
      });
    }

    return idle ? 'idle' : locked ? 'in_use' : 'open';
  }

  private async lock(
    pass: SwarmPass,
    copy: ContainerSwarmVolumeCopyEntity,
    row: ContainerSwarmVolumeEntity,
  ): Promise<void> {
    const server = pass.servers.get(copy.itemId);
    const locked = !!server && !(await this.volumeHosts.hold(server, row));

    await this.volumeState.patchCopy(copy, { state: 'outdated', held: locked, seenAt: new Date() });
  }
}
