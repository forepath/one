import { UpdatesRedisStore } from '@forepath/shared/backend/feature-updates';
import { LiveService } from '@forepath/shared/backend/util-live';
import { JobActivity, shouldRunApiHttp } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Subscription } from 'rxjs';

import { QUEUES_LIVE } from '../constants/queues-live.constants';
import { QUEUE_NOTICE_INTERVAL_MS, SERVICE_STATE_INTERVAL_MS } from '../constants/queues.constants';
import { QUEUES_ACCESS } from '../constants/queues.tokens';
import type { QueuesAccess } from '../types/queues-area.types';

/** Keeps the open pages up to date. Jobs change in every process, so this runs in all of them. */
@Injectable()
export class QueueNoticesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueNoticesService.name);
  private readonly changed = new Set<string>();
  private subscription: Subscription | null = null;
  private noticeTimer: NodeJS.Timeout | null = null;
  private stateTimer: NodeJS.Timeout | null = null;
  private lastStates: string | null = null;

  constructor(
    private readonly activity: JobActivity,
    private readonly live: LiveService,
    private readonly services: UpdatesRedisStore,
    @Inject(QUEUES_ACCESS) private readonly access: QueuesAccess,
  ) {}

  onModuleInit(): void {
    this.subscription = this.activity.changed$.subscribe((queue) => this.collect(queue));

    if (shouldRunApiHttp()) {
      this.stateTimer = setInterval(() => void this.compareStates(), SERVICE_STATE_INTERVAL_MS);
      this.stateTimer.unref();
    }
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();

    if (this.noticeTimer) clearTimeout(this.noticeTimer);

    if (this.stateTimer) clearInterval(this.stateTimer);
  }

  private collect(queue: string): void {
    this.changed.add(queue);

    if (this.noticeTimer) return;

    this.noticeTimer = setTimeout(() => {
      this.noticeTimer = null;

      for (const id of this.changed) this.send(id);

      this.changed.clear();
    }, QUEUE_NOTICE_INTERVAL_MS);
    this.noticeTimer.unref();
  }

  private async compareStates(): Promise<void> {
    try {
      const services = await this.services.listInstances();
      const states = services
        .map(({ instanceId, state, waitingLines = [] }) =>
          [instanceId, state, ...waitingLines.map(({ waiting }) => waiting)].join(' '),
        )
        .sort()
        .join('\n');

      if (this.lastStates !== null && this.lastStates !== states) this.send();

      this.lastStates = states;
    } catch (error) {
      this.logger.warn(`The state of the services could not be compared: ${(error as Error).message}`);
    }
  }

  private send(id?: string): void {
    for (const scope of this.access.liveScopes()) {
      this.live.changed(QUEUES_LIVE, { ...(id ? { id } : {}), action: 'updated' }, scope);
    }
  }
}
