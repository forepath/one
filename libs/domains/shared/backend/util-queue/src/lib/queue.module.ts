import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { DynamicModule, Inject, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
import type { Queue, QueueOptions } from 'bullmq';

import { createBullBoardAuthMiddlewareFromEnv } from './bull-board-auth';
import { defaultRemoveOnComplete, defaultRemoveOnFail } from './job-retention';
import { JobActivity } from './jobs/job-activity.service';
import { JobEnqueuer } from './jobs/job-enqueuer.service';
import { ScheduleRunsStore } from './jobs/schedule-runs.store';
import { createBullMqConnection, type BullMqConnectionHandle } from './queue-client';
import { readBullBoardPath, readQueueWorkerConcurrency, readRedisConnectionConfig } from './queue-connection.config';
import { shouldEnableBullBoard, shouldRegisterRepeatableJobs, shouldRunQueueWorkers } from './queue-role';

export const QUEUE_CONNECTION = 'QUEUE_CONNECTION';
const QUEUE_CONNECTION_HANDLE = 'QUEUE_CONNECTION_HANDLE';

/** Closes the shared GLIDE queue client after `@nestjs/bullmq` has shut down queues and workers (imported modules run their hooks first). */
@Injectable()
class QueueConnectionShutdown implements OnApplicationShutdown {
  constructor(@Inject(QUEUE_CONNECTION_HANDLE) private readonly handle: BullMqConnectionHandle) {}

  async onApplicationShutdown(): Promise<void> {
    await this.handle.close();
  }
}

export interface SharedQueueModuleOptions {
  /** Queue names to register (processors attach via @Processor in app modules). */
  queueNames: string[];
  /** Queues of the previous release that are still being emptied. They may also be in `queueNames`. */
  legacyQueueNames?: string[];
  /** Default worker concurrency for @Processor classes in this app. */
  workerConcurrency?: number;
}

@Module({})
export class SharedQueueModule {
  static forRoot(options: SharedQueueModuleOptions): DynamicModule {
    const redis = readRedisConnectionConfig();
    const handle = createBullMqConnection(redis);
    const { connection } = handle;
    const prefix = redis.keyPrefix;
    const legacyQueueNames = options.legacyQueueNames ?? [];
    const queueNames = [...new Set([...options.queueNames, ...legacyQueueNames])];
    const concurrency = options.workerConcurrency ?? readQueueWorkerConcurrency();
    const defaultJobOptions: QueueOptions['defaultJobOptions'] = {
      removeOnComplete: defaultRemoveOnComplete,
      removeOnFail: defaultRemoveOnFail,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    };
    const bullImports = [
      BullModule.forRoot({
        connection,
        prefix,
        defaultJobOptions,
      }),
      ...queueNames.map((name) =>
        BullModule.registerQueue({
          name,
          connection,
          prefix,
          defaultJobOptions,
        }),
      ),
    ];
    const imports: DynamicModule['imports'] = [...bullImports];
    const moduleExports: DynamicModule['exports'] = [BullModule, JobActivity, JobEnqueuer, ScheduleRunsStore];

    if (shouldEnableBullBoard() && queueNames.length > 0) {
      imports.push(
        BullBoardModule.forRoot({
          route: readBullBoardPath(),
          adapter: ExpressAdapter,
          middleware: createBullBoardAuthMiddlewareFromEnv(),
        }),
        BullBoardModule.forFeature(
          ...queueNames.map((name) => ({
            name,
            adapter: BullMQAdapter,
          })),
        ),
      );
    }

    return {
      module: SharedQueueModule,
      imports,
      exports: moduleExports,
      global: true,
      providers: [
        {
          provide: QUEUE_CONNECTION,
          useValue: { connection, prefix, concurrency },
        },
        { provide: QUEUE_CONNECTION_HANDLE, useValue: handle },
        QueueConnectionShutdown,
        JobActivity,
        ScheduleRunsStore,
        {
          provide: JobEnqueuer,
          useFactory: (activity: JobActivity, ...queues: Queue[]) =>
            new JobEnqueuer(
              queues.slice(0, options.queueNames.length),
              queues.slice(options.queueNames.length, options.queueNames.length + legacyQueueNames.length),
              activity,
            ),
          inject: [JobActivity, ...[...options.queueNames, ...legacyQueueNames].map((name) => getQueueToken(name))],
        },
      ],
    };
  }
}

export { shouldRegisterRepeatableJobs, shouldRunQueueWorkers };
