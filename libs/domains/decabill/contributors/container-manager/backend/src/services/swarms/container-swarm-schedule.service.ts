import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import { DEBOUNCE_MS } from '../../constants/swarm-timing.constants';
import { onRequest } from '../../utils/background-work.utils';

/** When a swarm is looked at next. */
@Injectable()
export class ContainerSwarmScheduleService implements OnModuleDestroy {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private work: ((swarmId: string) => Promise<void>) | null = null;

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);

    this.timers.clear();
  }

  /** Sets what looks at a swarm, once at the start. */
  callWhenDue(work: (swarmId: string) => Promise<void>): void {
    this.work = work;
  }

  /** Works on the swarm soon, in the background. */
  trigger(swarmId: string, delayMs = DEBOUNCE_MS): void {
    const tenantId = getTenantIdOrDefault();
    const key = `${tenantId}:${swarmId}`;
    const pending = this.timers.get(key);

    if (pending) clearTimeout(pending);

    const timer = setTimeout(() => {
      this.timers.delete(key);
      // Also when the job has started it: there is something to do.
      void onRequest(() => runWithTenantId(tenantId, () => this.work?.(swarmId) ?? Promise.resolve()));
    }, delayMs);

    timer.unref?.();
    this.timers.set(key, timer);
  }
}
