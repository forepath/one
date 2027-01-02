export type QueueJobState = 'waiting' | 'active' | 'delayed' | 'failed' | 'completed';

export type QueueJobCounts = Record<QueueJobState, number>;

export interface QueueSummary {
  name: string;
  counts: QueueJobCounts;
  /** Since when the oldest waiting job could have started. */
  oldestWaitingSince: string | null;
  /** Running workers that serve this queue. */
  workers: number;
  /** A queue of the previous release that is being emptied. */
  isLegacy: boolean;
}

/** Work that waits in the memory of a service, such as the chats of an agent manager. */
export interface ServiceWaitingLine {
  name: string;
  waiting: number;
  oldestWaitingSince: string | null;
}

/**
 * - `online`: it answers, and everything it needs works
 * - `limited`: it answers, but for example its database does not
 * - `unreachable`: it has missed three checks in a row
 * - `unknown`: it was never checked, or its version is too old to report its state
 */
export type QueueServiceState = 'online' | 'limited' | 'unreachable' | 'unknown';

export interface QueueService {
  id: string;
  serviceName: string;
  /** `api`, `worker`, `scheduler` or `all`. */
  role: string;
  /** What the installation calls it, such as the name of a workspace. */
  label: string | null;
  hostname: string;
  version: string;
  state: QueueServiceState;
  lastSeenAt: string | null;
  unreachableSince: string | null;
  problem: string | null;
  waitingLines: ServiceWaitingLine[];
}

/** Many services of the same kind in one line, such as the node agents. */
export interface QueueServiceGroup {
  name: string;
  online: number;
  offline: number;
}

export interface QueuesOverview {
  queues: QueueSummary[];
  /** Without a running scheduler, no schedule starts. */
  isSchedulerRunning: boolean;
  services: QueueService[];
  groups: QueueServiceGroup[];
}

export type QueueJobFieldValue = string | number | boolean | null;

export interface QueueJob {
  id: string;
  queue: string;
  /** Name of the job definition, such as `dunning`. */
  name: string;
  /** `find` looks for work and hands it out, `run` does it. */
  kind: 'find' | 'run';
  state: QueueJobState;
  attemptsMade: number;
  maxAttempts: number;
  createdAt: string;
  /** Start of a delayed job. */
  dueAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
  /** Only what the job names as visible. */
  fields: Record<string, QueueJobFieldValue>;
}

export interface QueueJobDetails extends QueueJob {
  /** Who has started or retried the job by hand, and when. */
  notes: string[];
}

export interface QueueJobList {
  items: QueueJob[];
  total: number;
  /** A filter by name only looks at the newest jobs. True if there are more. */
  isIncomplete: boolean;
}

export interface QueueScheduleRun {
  startedAt: string;
  finishedAt: string;
  result: 'completed' | 'failed';
  error: string | null;
}

export interface QueueSchedule {
  name: string;
  queue: string;
  isEnabled: boolean;
  /** Either an interval or a cron pattern. */
  everyMs: number | null;
  pattern: string | null;
  timezone: string | null;
  lastRun: QueueScheduleRun | null;
  nextRunAt: string | null;
}
