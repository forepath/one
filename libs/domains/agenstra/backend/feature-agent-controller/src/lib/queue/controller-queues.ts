import { defineQueues, type QueueDefinition, type RetiredSchedule } from '@forepath/shared/backend';

/** Work that keeps the process busy for minutes must not lose its job to another worker. */
const LONG_WORK_LOCK_MS = 600_000;

/**
 * Queues of the agent controller with their jobs at the same time per worker. Each one can be changed with
 * `QUEUE_WORKER_CONCURRENCY_<QUEUE>`.
 */
export const CONTROLLER_QUEUES = defineQueues([
  /** Looks for work and hands it out, so that no slow job delays a schedule. */
  { name: 'schedule', concurrency: 3 },
  { name: 'emails', concurrency: 5 },
  { name: 'webhooks', concurrency: 10 },
  /** Tasks and tickets an agent works on, which may take an hour. */
  { name: 'agent-runs', concurrency: 10, lockDurationMs: LONG_WORK_LOCK_MS },
  /** Separate, because a run waits for the answer to its handoff. */
  { name: 'agent-handoffs', concurrency: 5, lockDurationMs: LONG_WORK_LOCK_MS },
  /** Everything that talks to the computers of the workspaces. */
  { name: 'workspaces', concurrency: 10 },
  { name: 'deployments', concurrency: 3 },
  { name: 'knowledge', concurrency: 3, lockDurationMs: LONG_WORK_LOCK_MS },
  { name: 'maintenance', concurrency: 2 },
  { name: 'contributors', concurrency: 5 },
]);

/** The single queue of the previous release. Jobs that still wait there are processed. */
export const CONTROLLER_LEGACY_QUEUES: readonly QueueDefinition[] = [
  { name: 'agent-controller', lockDurationMs: LONG_WORK_LOCK_MS },
];

/** Schedules of earlier releases that must not fire any more. */
export const CONTROLLER_RETIRED_SCHEDULES: readonly RetiredSchedule[] = [
  // The filter rules for all workspaces were replaced by message filters.
  { name: 'filter-rules-sync.coordinator', scheduleId: 'coordinator.filter-rules-sync' },
  { name: 'filter-rules-sync.reconcile', scheduleId: 'coordinator.filter-rules-reconcile' },
];
