import { Injectable } from '@nestjs/common';

import { defineJob, type JobContext, type JobDefinition, type JobRunner } from './job-definition';
import { JobHistoryService } from './job-history.service';

@Injectable()
export class QueueHistoryCleanupRunner implements JobRunner<object> {
  constructor(private readonly history: JobHistoryService) {}

  async run(_payload: object, { signal }: JobContext): Promise<void> {
    await this.history.trim(Date.now(), signal);
  }
}

/** Removes finished jobs of all queues once their history is over. Every application adds it to one of its queues. */
export function queueHistoryCleanupJob(queue: string): JobDefinition {
  return defineJob({
    name: 'queue-history-cleanup',
    queue,
    schedule: { every: '1h', setting: 'QUEUE_HISTORY_CLEANUP_INTERVAL' },
    run: QueueHistoryCleanupRunner,
    attempts: 1,
    timeout: '30m',
  });
}
