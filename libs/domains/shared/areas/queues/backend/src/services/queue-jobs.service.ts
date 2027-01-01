import type { QueueJob, QueueJobDetails, QueueJobList, QueueJobState } from '@forepath/queues-api';
import { JobActivity, JobEnqueuer, JobRegistry } from '@forepath/shared/backend/util-queue';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Job, JobType, Queue } from 'bullmq';

import { MAX_SEARCHED_JOBS, SEARCH_PAGE_SIZE } from '../constants/queues.constants';
import type { ListQueueJobsDto } from '../dto/list-queue-jobs.dto';
import type { QueueAction } from '../types/queues-area.types';
import { cleanErrorText } from '../utils/clean-error-text.utils';
import { toQueueJob } from '../utils/queue-job-view.utils';

/** In the order of the list: what happens now, what comes next, what went wrong, what is done. */
const BULL_STATES: ReadonlyArray<readonly [JobType, QueueJobState]> = [
  ['active', 'active'],
  ['prioritized', 'waiting'],
  ['wait', 'waiting'],
  ['paused', 'waiting'],
  ['delayed', 'delayed'],
  ['failed', 'failed'],
  ['completed', 'completed'],
];

interface FoundJob {
  job: Job;
  state: QueueJobState;
}

/** BullMQ reads a range per state. This reads one range across all of them, newest first within each state. */
async function readRange(
  queue: Queue,
  types: typeof BULL_STATES,
  counts: Record<string, number>,
  offset: number,
  limit: number,
): Promise<FoundJob[]> {
  const found: FoundJob[] = [];
  let skipped = 0;

  for (const [type, state] of types) {
    const count = counts[type] ?? 0;
    const start = Math.max(0, offset - skipped);

    skipped += count;

    if (found.length >= limit) break;

    if (start >= count) continue;

    const jobs = await queue.getJobs([type], start, Math.min(count, start + limit - found.length) - 1, false);

    // A job may have moved on since it was counted
    found.push(...jobs.filter(Boolean).map((job) => ({ job, state })));
  }

  return found;
}

/** Reads and retries the jobs of one queue. */
@Injectable()
export class QueueJobsService {
  constructor(
    private readonly enqueuer: JobEnqueuer,
    private readonly registry: JobRegistry,
    private readonly activity: JobActivity,
  ) {}

  async list(queueName: string, { state, name, limit, offset }: ListQueueJobsDto): Promise<QueueJobList> {
    const queue = this.getQueue(queueName);
    const types = BULL_STATES.filter(([, ofType]) => !state || ofType === state);
    const counts = await queue.getJobCounts(...types.map(([type]) => type));
    const total = types.reduce((sum, [type]) => sum + (counts[type] ?? 0), 0);

    if (!name?.trim()) {
      return {
        items: (await readRange(queue, types, counts, offset, limit)).map((found) => this.toView(found)),
        total,
        isIncomplete: false,
      };
    }

    const wanted = name.trim().toLowerCase();
    const matches: FoundJob[] = [];

    for (let start = 0; start < Math.min(total, MAX_SEARCHED_JOBS); start += SEARCH_PAGE_SIZE) {
      const page = await readRange(queue, types, counts, start, SEARCH_PAGE_SIZE);

      matches.push(...page.filter(({ job }) => this.nameOf(job).toLowerCase().includes(wanted)));
    }

    return {
      items: matches.slice(offset, offset + limit).map((found) => this.toView(found)),
      total: matches.length,
      isIncomplete: total > MAX_SEARCHED_JOBS,
    };
  }

  async get(queueName: string, id: string): Promise<QueueJobDetails> {
    const { job, state } = await this.getJob(queueName, id);
    const { logs } = await this.getQueue(queueName).getJobLogs(id);

    return { ...this.toView({ job, state }), notes: logs.flatMap((line) => cleanErrorText(line) ?? []) };
  }

  /** Every job can run twice without harm, so a failed one may simply run again. */
  async retry(queueName: string, id: string, administrator: string): Promise<QueueAction> {
    const { job, state } = await this.getJob(queueName, id);

    if (state !== 'failed' || !this.registry.find(job.name)) {
      throw new ConflictException('Only a failed job can be retried');
    }

    await job.log(`Retried by ${administrator} at ${new Date().toISOString()}`);
    await job.retry('failed');
    this.activity.changed(queueName);

    return { kind: 'retry', queue: queueName, jobName: this.nameOf(job), jobId: id };
  }

  private toView({ job, state }: FoundJob): QueueJob {
    return toQueueJob(job, state, this.registry.find(job.name));
  }

  private nameOf(job: Job): string {
    return this.registry.find(job.name)?.definition.name ?? job.name;
  }

  private getQueue(name: string): Queue {
    const queue = this.enqueuer.all().find((candidate) => candidate.name === name);

    if (!queue) throw new NotFoundException('There is no such queue');

    return queue;
  }

  private async getJob(queueName: string, id: string): Promise<FoundJob> {
    const job = await this.getQueue(queueName).getJob(id);
    const bullState = await job?.getState();
    const state = BULL_STATES.find(([type]) => type === (bullState === 'waiting' ? 'wait' : bullState))?.[1];

    if (!job || !state) throw new NotFoundException('The job does not exist any more');

    return { job, state };
  }
}
