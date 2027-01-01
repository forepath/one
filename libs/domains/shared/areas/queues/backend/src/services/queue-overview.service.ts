import type { QueueJobCounts, QueueService, QueuesOverview, QueueSummary } from '@forepath/queues-api';
import { isRunning, type ServiceInstanceRecord, UpdatesRedisStore } from '@forepath/shared/backend/feature-updates';
import { ALL_QUEUES, JobEnqueuer, JobRegistry } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Queue } from 'bullmq';

import { QUEUE_SERVICE_GROUPS } from '../constants/queues.tokens';
import type { QueueServiceGroups } from '../types/queues-area.types';
import { cleanErrorText } from '../utils/clean-error-text.utils';

async function countJobs(queue: Queue): Promise<QueueJobCounts> {
  const counts = await queue.getJobCounts('wait', 'paused', 'prioritized', 'active', 'delayed', 'failed', 'completed');

  return {
    waiting: (counts.wait ?? 0) + (counts.paused ?? 0) + (counts.prioritized ?? 0),
    active: counts.active ?? 0,
    delayed: counts.delayed ?? 0,
    failed: counts.failed ?? 0,
    completed: counts.completed ?? 0,
  };
}

async function findOldestWaiting(queue: Queue): Promise<string | null> {
  const jobs = (await queue.getJobs(['wait', 'prioritized'], 0, 0, true)).filter(Boolean);

  if (jobs.length === 0) return null;

  return new Date(Math.min(...jobs.map((job) => job.timestamp + (job.opts?.delay ?? 0)))).toISOString();
}

function toQueueService(record: ServiceInstanceRecord): QueueService {
  return {
    id: record.instanceId,
    serviceName: record.serviceName,
    role: record.role,
    label: record.label ?? null,
    hostname: record.hostname,
    version: record.installedVersion,
    state: record.state,
    lastSeenAt: record.lastHeartbeatAt || null,
    unreachableSince: record.unreachableSince,
    problem: cleanErrorText(record.problem),
    waitingLines: record.waitingLines ?? [],
  };
}

function byName(a: QueueService, b: QueueService): number {
  return (
    a.serviceName.localeCompare(b.serviceName) ||
    a.role.localeCompare(b.role) ||
    (a.label ?? a.hostname).localeCompare(b.label ?? b.hostname)
  );
}

/** What all queues and the services behind them are doing. */
@Injectable()
export class QueueOverviewService {
  private readonly currentQueues: ReadonlySet<string>;

  constructor(
    private readonly enqueuer: JobEnqueuer,
    private readonly services: UpdatesRedisStore,
    registry: JobRegistry,
    @Optional() @Inject(QUEUE_SERVICE_GROUPS) private readonly groups?: QueueServiceGroups,
  ) {
    this.currentQueues = new Set(registry.queues.map(({ name }) => name));
  }

  async read(): Promise<QueuesOverview> {
    const [services, groups] = await Promise.all([this.services.listInstances(), this.groups?.list() ?? []]);
    const running = services.filter(isRunning);
    const queues = await Promise.all(this.enqueuer.all().map((queue) => this.summarize(queue, running)));

    return {
      queues: queues.filter((queue) => !queue.isLegacy || Object.values(queue.counts).some((count) => count > 0)),
      isSchedulerRunning: running.some(({ runsSchedules }) => runsSchedules),
      services: services.map(toQueueService).sort(byName),
      groups,
    };
  }

  private async summarize(queue: Queue, running: readonly ServiceInstanceRecord[]): Promise<QueueSummary> {
    const [counts, oldest] = await Promise.all([countJobs(queue), findOldestWaiting(queue)]);
    const isLegacy = !this.currentQueues.has(queue.name);

    return {
      name: queue.name,
      counts,
      oldestWaitingSince: oldest,
      // Every worker also empties the queues of the previous release
      workers: running.filter(({ queues = [] }) =>
        isLegacy ? queues.length > 0 : queues.includes(ALL_QUEUES) || queues.includes(queue.name),
      ).length,
      isLegacy,
    };
  }
}
