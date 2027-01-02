import type { Type } from '@nestjs/common';
import type { Job } from 'bullmq';

import { buildCoordinatorJobId } from '../job-id.util';

import { toMs, type Duration } from './duration.utils';

/** What a job is told about its run, next to its payload. */
export interface JobContext {
  job: Job;
  /** 1 for the first try. */
  attempt: number;
  maxAttempts: number;
  /** Aborted when the time limit is over. Work that can stop early should listen to it. */
  signal: AbortSignal;
  /** Puts the job back for a while without counting a failed attempt. Ends the current run. */
  postpone(delayMs: number): Promise<never>;
}

/** Finds what is due. Returned payloads become one job each; a finder may also enqueue on its own. */
export interface JobFinder<TPayload extends object, TStart extends object = object> {
  find(start: TStart, context: JobContext): Promise<readonly TPayload[] | void> | AsyncIterable<TPayload>;
}

/** What a finder returns: the payload without the tenant. */
export type FoundPayload<TPayload extends object> = Omit<TPayload, 'tenantId'>;

export interface JobRunner<TPayload extends object> {
  run(payload: TPayload, context: JobContext): Promise<void>;
}

interface JobScheduleBase {
  /** Identity of the schedule in Redis, if it differs from the job name. */
  id?: string;
  /** Switches the schedule off. Read when the scheduler starts. */
  enabled?: () => boolean;
}

export interface IntervalSchedule extends JobScheduleBase {
  every: Duration;
  /** Setting that replaces the interval: milliseconds or a text such as `15m`. */
  setting?: string;
  /** A setting of 0 or less switches the schedule off instead of falling back to the default. */
  zeroDisables?: boolean;
}

export interface CronSchedule extends JobScheduleBase {
  cron: string;
  setting?: string;
  tz?: string;
  tzSetting?: string;
}

export type JobSchedule = IntervalSchedule | CronSchedule;

/** How long a finished job can still be looked up. `none` removes it at once. */
export type HistoryDuration = Duration | 'none';

/** What is needed to enqueue a job. Services that start their own job use it, so that they do not import its runner. */
export interface JobTargetOptions<TPayload extends object> {
  /** Name without ending, e.g. `subscription-expiration`. */
  name: string;
  queue: string;
  /** Name in BullMQ of the job that does the work. Default `<name>.unit`. */
  unitName?: string;
  /** Name in BullMQ of the job that finds the work. Default `<name>.coordinator`. */
  coordinatorName?: string;
  /** Queue of the finder. Default `schedule`. */
  coordinatorQueue?: string;
  /** Parts of the job id. The same id is never waiting or running twice. */
  id?: (payload: TPayload) => ReadonlyArray<string | number | undefined>;
  attempts?: number;
  /** First waiting time after a failed attempt; it doubles every time. */
  backoff?: Duration;
  /** Jobs without a number go first; among the others, the lowest number does. */
  priority?: number;
  history?: { completed?: HistoryDuration; failed?: HistoryDuration };
}

export interface JobOptions<TPayload extends object, TStart extends object = object>
  extends JobTargetOptions<TPayload> {
  schedule?: JobSchedule;
  /** `tenant`: every job belongs to a tenant and runs inside it. Default `application`. */
  per?: 'application' | 'tenant';
  /** Without a finder, a scheduled job runs directly, or once per tenant. The tenant is added to what it finds. */
  find?: Type<JobFinder<FoundPayload<TPayload>, TStart>>;
  /** The finder looks at all tenants in one go and returns the tenant with each payload. */
  findOnce?: boolean;
  run: Type<JobRunner<TPayload>>;
  /** What the job changes, e.g. `subscription:<id>`. Jobs with the same key run one after the other. */
  lock?: (payload: TPayload) => string | readonly string[];
  /** Time limit of one run. A function follows a setting that is longer than the usual time. */
  timeout: Duration | (() => number);
  findTimeout?: Duration;
  /** The worker reads the settings again first, e.g. because credentials were saved a moment ago. */
  freshSettings?: boolean;
  /** Payload fields administrators may see. Everything else stays hidden. */
  visible?: ReadonlyArray<Extract<keyof TPayload, string>>;
}

export interface JobTarget<TPayload extends object = object> extends JobTargetOptions<TPayload> {
  unitName: string;
  coordinatorName: string;
  coordinatorQueue: string;
  attempts: number;
  backoffMs: number;
  /** Undefined means removed at once. */
  completedAgeMs: number | undefined;
  failedAgeMs: number | undefined;
}

export interface JobDefinition<TPayload extends object = object, TStart extends object = object>
  extends JobTarget<TPayload>,
    Omit<JobOptions<TPayload, TStart>, keyof JobTarget> {
  per: 'application' | 'tenant';
  timeoutMs: () => number;
  findTimeoutMs: number;
  scheduleId: string;
  /** True when the schedule starts a job that only hands out work. */
  handsOut: boolean;
}

/** Job definitions of any payload, as they are kept in lists. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- payloads differ per job; the definition itself is typed
export type AnyJobDefinition = JobDefinition<any, any>;

export const SCHEDULE_QUEUE_NAME = 'schedule';
export const DEFAULT_COMPLETED_HISTORY: Duration = '48h';
export const DEFAULT_FAILED_HISTORY: Duration = '14d';

const JOB_NAME_PATTERN = /^[a-z][a-z0-9]*([.-][a-z0-9]+)*$/;

/** Name, queue and attempts of a job, without the code that runs it. */
export function defineJobTarget<TPayload extends object>(options: JobTargetOptions<TPayload>): JobTarget<TPayload> {
  if (!JOB_NAME_PATTERN.test(options.name)) {
    throw new Error(`Invalid job name "${options.name}"`);
  }

  return {
    ...options,
    unitName: options.unitName ?? `${options.name}.unit`,
    coordinatorName: options.coordinatorName ?? `${options.name}.coordinator`,
    coordinatorQueue: options.coordinatorQueue ?? SCHEDULE_QUEUE_NAME,
    attempts: options.attempts ?? 3,
    backoffMs: toMs(options.backoff ?? '5s'),
    completedAgeMs: historyAge(options.history?.completed ?? DEFAULT_COMPLETED_HISTORY),
    failedAgeMs: historyAge(options.history?.failed ?? DEFAULT_FAILED_HISTORY),
  };
}

/** Describes one job completely: name, queue, schedule, attempts, time limit and history. */
export function defineJob<TPayload extends object, TStart extends object = object>(
  options: JobOptions<TPayload, TStart>,
): JobDefinition<TPayload, TStart> {
  const { timeout } = options;
  const timeoutMs = typeof timeout === 'function' ? timeout : () => toMs(timeout);

  if (timeoutMs() === 0) {
    throw new Error(`The job "${options.name}" needs a time limit`);
  }

  const per = options.per ?? 'application';

  return {
    ...options,
    ...defineJobTarget(options),
    per,
    timeoutMs,
    findTimeoutMs: toMs(options.findTimeout ?? '10m'),
    scheduleId: buildCoordinatorJobId(options.schedule?.id ?? options.name),
    handsOut: !!options.find || (per === 'tenant' && !!options.schedule),
  };
}

/** Queue and job name a schedule starts: the finder, or the work itself when there is nothing to find. */
export function scheduledJobOf(definition: AnyJobDefinition): { queue: string; jobName: string } {
  return definition.handsOut
    ? { queue: definition.coordinatorQueue, jobName: definition.coordinatorName }
    : { queue: definition.queue, jobName: definition.unitName };
}

function historyAge(duration: HistoryDuration): number | undefined {
  return duration === 'none' ? undefined : toMs(duration);
}
