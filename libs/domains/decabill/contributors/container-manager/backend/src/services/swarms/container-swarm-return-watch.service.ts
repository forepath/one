import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import { RETURN_SLOW_POLL_MS } from '../../constants/swarm-timing.constants';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { swarmReadyNodesScript } from '../../utils/swarms/swarm-node-scripts.utils';

import { ContainerSwarmManagersService } from './container-swarm-managers.service';
import { ContainerSwarmScheduleService } from './container-swarm-schedule.service';

/** A server with local data that is down: how often is looked whether it is back, first and after a while. */
const RETURN_POLL_MS = 5_000;
const RETURN_SLOW_AFTER_MS = 10 * 60_000;
/** Every pass starts the looks again, so they end by themselves. */
const MAX_RETURN_POLLS = 15;

/** Waits for the return of servers with local data. */
@Injectable()
export class ContainerSwarmReturnWatchService implements OnModuleDestroy {
  /** By swarm: servers whose return is waited for, and the next look. */
  private readonly returning = new Map<string, { nodeIds: string; since: number; timer: NodeJS.Timeout }>();

  constructor(
    private readonly managers: ContainerSwarmManagersService,
    private readonly schedule: ContainerSwarmScheduleService,
  ) {}

  onModuleDestroy(): void {
    for (const { timer } of this.returning.values()) clearTimeout(timer);

    this.returning.clear();
  }

  /**
   * Swarm starts a service again as soon as its server is back, also on data of an older snapshot. So the data is
   * compared right then, not only with the next job.
   */
  watchReturn({ swarm, nodes }: SwarmPass, view: SwarmVolumesView): void {
    const key = `${getTenantIdOrDefault()}:${swarm.id}`;
    const known = this.returning.get(key);
    const ids = nodes
      .filter(
        ({ itemId, state, dockerNodeId }) =>
          dockerNodeId &&
          state !== 'ready' &&
          state !== 'leaving' &&
          view.copies.some((copy) => copy.itemId === itemId && !(copy.state === 'retired' && copy.held)),
      )
      .map(({ dockerNodeId }) => dockerNodeId as string)
      .sort();

    clearTimeout(known?.timer);
    this.returning.delete(key);

    if (ids.length === 0) return;

    const nodeIds = ids.join(' ');

    this.lookForReturn(key, swarm.id, nodeIds, known?.nodeIds === nodeIds ? known.since : Date.now(), MAX_RETURN_POLLS);
  }

  private lookForReturn(key: string, swarmId: string, nodeIds: string, since: number, left: number): void {
    const tenantId = getTenantIdOrDefault();
    const look = async (): Promise<void> => {
      const result = await this.managers
        .onManager(swarmId, swarmReadyNodesScript(nodeIds.split(' ')))
        .catch(() => null);

      // Replaced by a newer pass meanwhile.
      if (this.returning.get(key)?.timer !== timer) return;

      if (result?.stdout?.trim()) this.schedule.trigger(swarmId, 0);
      else if (left > 1) this.lookForReturn(key, swarmId, nodeIds, since, left - 1);
    };
    const timer = setTimeout(
      () => void runWithTenantId(tenantId, look),
      Date.now() - since < RETURN_SLOW_AFTER_MS ? RETURN_POLL_MS : RETURN_SLOW_POLL_MS,
    );

    timer.unref?.();
    this.returning.set(key, { nodeIds, since, timer });
  }
}
