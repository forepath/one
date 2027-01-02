import { Logger } from '@nestjs/common';
import type { Job, JobsOptions, Queue } from 'bullmq';

import { RUN_NOW_ID } from '../constants/queue.constants';
import { enqueueUnitJob, isInFlight } from '../enqueue-unit-job';
import { buildJobId } from '../job-id.util';

import type { JobActivity } from './job-activity.service';
import { type AnyJobDefinition, type JobTarget, scheduledJobOf } from './job-definition';

type JobRemovalField = 'attempts' | 'backoffMs' | 'completedAgeMs' | 'failedAgeMs';

export interface EnqueueOptions {
  delayMs?: number;
  attempts?: number;
  /** Replaces the id rule of the definition, e.g. to send a repeated message only once per minute. */
  id?: ReadonlyArray<string | number | undefined>;
}

/** Puts jobs into the queue their definition names. */
export class JobEnqueuer {
  private readonly logger = new Logger(JobEnqueuer.name);
  private readonly queues: ReadonlyMap<string, Queue>;

  /**
   * @param legacyQueues Queues of the previous release that are still being emptied. A job waiting there is not added
   *   a second time. Can be removed one release after the split into several queues.
   */
  constructor(
    queues: readonly Queue[],
    private readonly legacyQueues: readonly Queue[] = [],
    private readonly activity?: JobActivity,
  ) {
    this.queues = new Map(queues.map((queue) => [queue.name, queue]));
  }

  /** Every queue of the application, with those of the previous release at the end. */
  all(): readonly Queue[] {
    return [...this.queues.values(), ...this.legacyQueues.filter(({ name }) => !this.queues.has(name))];
  }

  queue(name: string): Queue {
    const queue = this.queues.get(name);

    if (!queue) {
      throw new Error(`Unknown queue "${name}"`);
    }

    return queue;
  }

  /** Adds the job that does the work, unless the same one is waiting or running already. */
  async enqueue<TPayload extends object>(
    target: JobTarget<TPayload>,
    payload: TPayload,
    options: EnqueueOptions = {},
  ): Promise<void> {
    await this.add(target.queue, target.unitName, payload, options.id ?? jobIdOf(target, payload), {
      ...jobOptionsOf(target),
      ...(target.priority ? { priority: target.priority } : {}),
      ...(options.attempts ? { attempts: options.attempts } : {}),
      ...(options.delayMs ? { delay: options.delayMs } : {}),
    });
  }

  /** Starts the finder of a job by hand. */
  async start<TStart extends object>(
    target: Pick<JobTarget, 'coordinatorQueue' | 'coordinatorName' | JobRemovalField>,
    start: TStart,
    id: ReadonlyArray<string | number | undefined>,
  ): Promise<void> {
    await this.add(target.coordinatorQueue, target.coordinatorName, start, id, jobOptionsOf(target));
  }

  /** Starts what a schedule would start, right now. Twice at the same time has no effect. */
  async runScheduleNow(definition: AnyJobDefinition): Promise<Job | undefined> {
    const { queue, jobName } = scheduledJobOf(definition);
    const id = [RUN_NOW_ID, definition.name];

    await this.add(queue, jobName, {}, id, jobOptionsOf(definition));

    return this.queue(queue).getJob(buildJobId(RUN_NOW_ID, definition.name));
  }

  private async add(
    queueName: string,
    jobName: string,
    payload: object,
    id: ReadonlyArray<string | number | undefined>,
    opts: Omit<JobsOptions, 'jobId'>,
  ): Promise<void> {
    const queue = this.queue(queueName);
    const [namespace, ...parts] = id;

    if (await this.waitsInLegacyQueue(queue, buildJobId(String(namespace), ...parts))) {
      return;
    }

    await enqueueUnitJob({
      queue,
      jobName,
      payload,
      jobIdNamespace: String(namespace),
      jobIdParts: [...parts],
      opts,
    });
    this.activity?.changed(queueName);
  }

  private async waitsInLegacyQueue(target: Queue, jobId: string): Promise<boolean> {
    for (const legacy of this.legacyQueues) {
      if (legacy.name !== target.name && (await isInFlight(legacy, jobId))) {
        this.logger.debug(`Job ${jobId} still waits in the old queue ${legacy.name}`);

        return true;
      }
    }

    return false;
  }
}

/** Without an own rule, every field of the payload is part of the id. */
export function jobIdOf<TPayload extends object>(
  definition: Pick<JobTarget<TPayload>, 'name' | 'id'>,
  payload: TPayload,
): ReadonlyArray<string | number | undefined> {
  if (definition.id) {
    return definition.id(payload);
  }

  const values = Object.values(payload);

  if (values.some((value) => value !== undefined && typeof value !== 'string' && typeof value !== 'number')) {
    throw new Error(`The job "${definition.name}" needs an id rule, because its payload holds more than ids`);
  }

  return [definition.name, ...values];
}

/** Attempts and removal of a job. Everything that is kept is trimmed by the history cleanup. */
function jobOptionsOf(definition: Pick<JobTarget, JobRemovalField>): Omit<JobsOptions, 'jobId'> {
  return {
    attempts: definition.attempts,
    backoff: { type: 'exponential', delay: definition.backoffMs },
    removeOnComplete: definition.completedAgeMs === undefined,
    removeOnFail: definition.failedAgeMs === undefined,
  };
}
