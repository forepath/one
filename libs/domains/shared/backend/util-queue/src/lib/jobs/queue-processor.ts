import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Optional, type Type } from '@nestjs/common';
import type { Job } from 'bullmq';

import { JobActivity } from './job-activity.service';
import { JobDispatcher } from './job-dispatcher.service';
import { readQueueConcurrency, type QueueDefinition } from './queue-definition';

/** The worker of one queue. All of them hand their jobs to the dispatcher. */
export function createQueueProcessor(queue: QueueDefinition): Type<WorkerHost> {
  @Processor(queue.name, {
    concurrency: readQueueConcurrency(queue),
    ...(queue.lockDurationMs ? { lockDuration: queue.lockDurationMs } : {}),
  })
  class QueueProcessor extends WorkerHost {
    constructor(
      @Inject(JobDispatcher) private readonly dispatcher: JobDispatcher,
      @Optional() @Inject(JobActivity) private readonly activity?: JobActivity,
    ) {
      super();
    }

    async process(job: Job, token?: string): Promise<void> {
      this.activity?.changed(queue.name);

      try {
        await this.dispatcher.process(job, token);
      } finally {
        this.activity?.changed(queue.name);
      }
    }
  }

  Object.defineProperty(QueueProcessor, 'name', { value: `QueueProcessor(${queue.name})` });

  return QueueProcessor;
}
