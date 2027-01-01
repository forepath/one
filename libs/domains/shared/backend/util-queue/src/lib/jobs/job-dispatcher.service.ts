import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';

import { RUN_NOW_ID } from '../constants/queue.constants';

import type { AnyJobDefinition, JobContext, JobFinder, JobRunner } from './job-definition';
import { JobEnqueuer } from './job-enqueuer.service';
import { JobLockService } from './job-lock.service';
import { JobRegistry, type RegisteredJob } from './job-registry';
import { JOB_SCOPE, type JobScope } from './job-scope';
import { type ScheduleRun, ScheduleRunsStore } from './schedule-runs.store';

const LOCK_WAIT_MIN_MS = 1_000;
const LOCK_WAIT_SPREAD_MS = 4_000;

export class JobTimeoutError extends Error {
  constructor(jobName: string, timeoutMs: number) {
    super(`The job "${jobName}" did not finish within ${Math.round(timeoutMs / 1000)} seconds`);
    this.name = 'JobTimeoutError';
  }
}

/** Runs every job of every queue: looks up its definition and calls its finder or runner. */
@Injectable()
export class JobDispatcher {
  private readonly logger = new Logger(JobDispatcher.name);

  constructor(
    private readonly registry: JobRegistry,
    private readonly enqueuer: JobEnqueuer,
    private readonly locks: JobLockService,
    private readonly moduleRef: ModuleRef,
    @Inject(JOB_SCOPE) private readonly scope: JobScope,
    @Optional() private readonly scheduleRuns?: ScheduleRunsStore,
  ) {}

  async process(job: Job, token?: string): Promise<void> {
    const registered = this.registry.find(job.name);

    if (!registered) {
      throw new UnrecoverableError(`Unknown job "${job.name}"`);
    }

    await (isScheduledRun(job) ? this.recorded(registered, job, token) : this.start(registered, job, token));
  }

  /** Keeps when the schedule last ran and how it ended. */
  private async recorded(registered: RegisteredJob, job: Job, token?: string): Promise<void> {
    const startedAt = new Date().toISOString();
    const record = (run: Pick<ScheduleRun, 'result' | 'error'>) =>
      this.scheduleRuns?.record(registered.definition.scheduleId, {
        startedAt,
        finishedAt: new Date().toISOString(),
        ...run,
      });

    try {
      await this.start(registered, job, token);
    } catch (error) {
      // Put back to wait for another job: the run is not over yet.
      if (!(error instanceof DelayedError)) await record({ result: 'failed', error: (error as Error).message });

      throw error;
    }

    await record({ result: 'completed' });
  }

  private async start({ definition, kind }: RegisteredJob, job: Job, token?: string): Promise<void> {
    if (kind === 'find') {
      await this.withTimeout(job, token, definition.findTimeoutMs, (context) => this.find(definition, context));

      return;
    }

    await this.runLocked(definition, job, token);
  }

  /** Without a payload, the finder runs once per tenant; started by hand for one tenant, only there. */
  private async find(definition: AnyJobDefinition, context: JobContext): Promise<void> {
    const start = (context.job.data ?? {}) as Record<string, unknown>;

    if (definition.per === 'application' || definition.findOnce) {
      await this.handOut(definition, start, {}, context);

      return;
    }

    if (this.scope.requiredFields.length > 0 && this.scope.requiredFields.every((field) => start[field])) {
      const fields = Object.fromEntries(this.scope.requiredFields.map((field) => [field, start[field]]));

      await this.scope.within(
        definition,
        start,
        () => this.handOut(definition, start, fields, context),
        String(context.job.id),
      );

      return;
    }

    const failures: Error[] = [];

    await this.scope.each(async (fields) => {
      // One tenant with a problem does not hold up the others.
      await this.handOut(definition, start, fields, context).catch((error: Error) => {
        this.logger.warn(`Finding work for "${definition.name}" failed: ${error.message}`);
        failures.push(error);
      });
    });

    if (failures.length > 0) {
      throw failures[0];
    }
  }

  private async handOut(
    definition: AnyJobDefinition,
    start: object,
    fields: Record<string, unknown>,
    context: JobContext,
  ): Promise<void> {
    if (!definition.find) {
      await this.enqueue(definition, fields);

      return;
    }

    const finder: JobFinder<object> = this.moduleRef.get(definition.find, { strict: false });
    const found = finder.find(start, context);

    if (isAsyncIterable(found)) {
      for await (const payload of found) {
        context.signal.throwIfAborted();
        await this.enqueue(definition, { ...payload, ...fields });
      }

      return;
    }

    const payloads = (await found) as readonly object[] | undefined;

    for (const payload of payloads ?? []) {
      context.signal.throwIfAborted();
      await this.enqueue(definition, { ...payload, ...fields });
    }
  }

  private async enqueue(definition: AnyJobDefinition, payload: Record<string, unknown>): Promise<void> {
    if (definition.per === 'tenant') {
      const missing = this.scope.requiredFields.filter((field) => !payload[field]);

      if (missing.length > 0) {
        throw new Error(`Cannot enqueue "${definition.name}" without ${missing.join(', ')}`);
      }
    }

    await this.enqueuer.enqueue(definition, payload);
  }

  private async runLocked(definition: AnyJobDefinition, job: Job, token?: string): Promise<void> {
    const payload = (job.data ?? {}) as Record<string, unknown>;
    // A run over its time limit may still be working: its own id keeps the next attempt waiting until it is done.
    const keys = [`job:${job.name}:${String(job.id)}`, ...[definition.lock?.(payload) ?? []].flat()];
    const release = await this.locks.acquire(keys);

    if (!release) {
      await postpone(job, token, LOCK_WAIT_MIN_MS + Math.random() * LOCK_WAIT_SPREAD_MS);

      return;
    }

    await this.withTimeout(
      job,
      token,
      definition.timeoutMs(),
      (context) => this.run(definition, payload, context),
      release,
    );
  }

  private async run(definition: AnyJobDefinition, payload: object, context: JobContext): Promise<void> {
    if (definition.freshSettings) {
      await this.scope.refreshSettings?.();
    }

    const runner: JobRunner<object> = this.moduleRef.get(definition.run, { strict: false });
    const work = () => runner.run(payload, context);

    await (definition.per === 'tenant'
      ? this.scope.within(definition, payload as Record<string, unknown>, work, String(context.job.id))
      : work());
  }

  /** Ends the job at its time limit. `settled` is called when the work itself is over, which may be later. */
  private async withTimeout(
    job: Job,
    token: string | undefined,
    timeoutMs: number,
    work: (context: JobContext) => Promise<void>,
    settled?: () => Promise<void>,
  ): Promise<void> {
    const abort = new AbortController();
    const context: JobContext = {
      job,
      attempt: job.attemptsMade + 1,
      maxAttempts: job.opts?.attempts ?? 1,
      signal: abort.signal,
      postpone: (delayMs) => postpone(job, token, delayMs),
    };
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        const error = new JobTimeoutError(job.name, timeoutMs);

        abort.abort(error);
        reject(error);
      }, timeoutMs);
    });
    const running = (async () => {
      try {
        await work(context);
      } finally {
        await settled?.();
      }
    })();

    // After the time limit nobody waits for the work any more; its error must not end the process.
    running.catch(() => undefined);

    try {
      await Promise.race([running, limit]);
    } finally {
      clearTimeout(timer);
    }
  }
}

async function postpone(job: Job, token: string | undefined, delayMs: number): Promise<never> {
  await job.moveToDelayed(Date.now() + Math.round(delayMs), token);
  throw new DelayedError();
}

/** Started by its schedule, or by an administrator in its place. */
function isScheduledRun(job: Job): boolean {
  return !!job.repeatJobKey || !!job.id?.startsWith(`${RUN_NOW_ID}.`);
}

function isAsyncIterable(value: unknown): value is AsyncIterable<object> {
  return typeof (value as AsyncIterable<object> | undefined)?.[Symbol.asyncIterator] === 'function';
}
