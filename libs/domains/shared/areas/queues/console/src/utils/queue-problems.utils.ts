import type { QueuesOverview } from '@forepath/queues-api';

export interface QueueProblems {
  isSchedulerMissing: boolean;
  /** Queues with waiting work that no running worker serves. */
  queuesWithoutWorker: readonly string[];
}

/** Why jobs wait without anyone working on them. */
export function findProblems(overview: QueuesOverview | null): QueueProblems {
  return {
    isSchedulerMissing: overview?.isSchedulerRunning === false,
    queuesWithoutWorker: (overview?.queues ?? [])
      .filter(({ workers, isLegacy, counts }) => workers === 0 && (!isLegacy || counts.waiting > 0))
      .map(({ name }) => name),
  };
}
