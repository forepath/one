import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, type Type } from '@nestjs/common';
import type { Job } from 'bullmq';

import { JobDispatcher } from './job-dispatcher.service';
import { readQueueConcurrency, type QueueDefinition } from './queue-definition';

/** The worker of one queue. All of them hand their jobs to the dispatcher. */
export function createQueueProcessor(queue: QueueDefinition): Type<WorkerHost> {
  @Processor(queue.name, {
    concurrency: readQueueConcurrency(queue),
    ...(queue.lockDurationMs ? { lockDuration: queue.lockDurationMs } : {}),
  })
  class QueueProcessor extends WorkerHost {
    constructor(@Inject(JobDispatcher) private readonly dispatcher: JobDispatcher) {
      super();
    }

    process(job: Job, token?: string): Promise<void> {
      return this.dispatcher.process(job, token);
    }
  }

  Object.defineProperty(QueueProcessor, 'name', { value: `QueueProcessor(${queue.name})` });

  return QueueProcessor;
}
