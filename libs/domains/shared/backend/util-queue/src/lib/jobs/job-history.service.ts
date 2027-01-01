import { Logger } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';

import { toMs } from './duration.utils';
import { DEFAULT_COMPLETED_HISTORY, DEFAULT_FAILED_HISTORY } from './job-definition';
import type { JobRegistry } from './job-registry';

/** Runs of every schedule that stay, however old they are. */
export const KEPT_SCHEDULE_RUNS = 3;

const PAGE_SIZE = 500;
const REMOVE_PARALLEL = 25;
/** Upper limit per queue and run, so that the first cleanup of an old installation does not take hours. */
const MAX_REMOVED_PER_RUN = 50_000;

type FinishedState = 'completed' | 'failed';

/**
 * Trims the list of finished jobs. BullMQ's own age limit applies to a whole queue and would also remove the last runs
 * of a monthly schedule, which have to stay.
 */
export class JobHistoryService {
  private readonly logger = new Logger(JobHistoryService.name);

  constructor(
    private readonly registry: JobRegistry,
    private readonly queues: readonly Queue[],
  ) {}

  async trim(now = Date.now(), signal?: AbortSignal): Promise<number> {
    let removed = 0;

    for (const queue of this.queues) {
      for (const state of ['completed', 'failed'] as const) {
        signal?.throwIfAborted();
        removed += await this.trimState(queue, state, now, signal);
      }
    }

    if (removed > 0) {
      this.logger.log(`Removed ${removed} finished job(s) past their history`);
    }

    return removed;
  }

  private async trimState(queue: Queue, state: FinishedState, now: number, signal?: AbortSignal): Promise<number> {
    const youngest = now - this.shortestAge(state);
    let offset = 0;
    let removed = 0;
    // Newest first would mean reading the whole list, so old runs of a schedule wait here until three newer are found.
    const oldRuns = new Map<string, Job[]>();

    while (removed < MAX_REMOVED_PER_RUN) {
      signal?.throwIfAborted();

      const page = (await queue.getJobs([state], offset, offset + PAGE_SIZE - 1, true)).filter(Boolean);

      if (page.length === 0) break;

      const expired: Job[] = [];
      let reachedYoung = false;

      for (const job of page) {
        const finishedAt = job.finishedOn ?? job.timestamp;

        if (finishedAt > youngest) {
          reachedYoung = true;
          break;
        }

        if (finishedAt > now - this.ageOf(job.name, state)) continue;

        if (!job.repeatJobKey) {
          expired.push(job);
          continue;
        }

        const runs = oldRuns.get(job.repeatJobKey) ?? [];

        runs.push(job);
        oldRuns.set(job.repeatJobKey, runs);

        if (runs.length > KEPT_SCHEDULE_RUNS) expired.push(runs.shift() as Job);
      }

      const gone = await removeAll(expired);

      removed += gone;
      offset += page.length - gone;

      if (reachedYoung || page.length < PAGE_SIZE) break;
    }

    return removed;
  }

  private ageOf(jobName: string, state: FinishedState): number {
    const definition = this.registry.find(jobName)?.definition;
    const age = state === 'completed' ? definition?.completedAgeMs : definition?.failedAgeMs;

    return age ?? defaultAge(state);
  }

  private shortestAge(state: FinishedState): number {
    return Math.min(
      defaultAge(state),
      ...this.registry.definitions
        .map((definition) => (state === 'completed' ? definition.completedAgeMs : definition.failedAgeMs))
        .filter((age): age is number => age !== undefined),
    );
  }
}

function defaultAge(state: FinishedState): number {
  return toMs(state === 'completed' ? DEFAULT_COMPLETED_HISTORY : DEFAULT_FAILED_HISTORY);
}

async function removeAll(jobs: readonly Job[]): Promise<number> {
  let removed = 0;

  for (let index = 0; index < jobs.length; index += REMOVE_PARALLEL) {
    const results = await Promise.allSettled(jobs.slice(index, index + REMOVE_PARALLEL).map((job) => job.remove()));

    removed += results.filter(({ status }) => status === 'fulfilled').length;
  }

  return removed;
}
