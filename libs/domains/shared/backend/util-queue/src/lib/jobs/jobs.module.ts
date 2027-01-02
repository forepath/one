import { getQueueToken } from '@nestjs/bullmq';
import { ClassProvider, Module, type DynamicModule, type ModuleMetadata, type Provider } from '@nestjs/common';
import type { Queue } from 'bullmq';

import { shouldRegisterRepeatableJobs, shouldRunQueueWorkers } from '../queue-role';

import type { AnyJobDefinition } from './job-definition';
import { JobDispatcher } from './job-dispatcher.service';
import { JobEnqueuer } from './job-enqueuer.service';
import { JobHistoryService } from './job-history.service';
import { JobLockService } from './job-lock.service';
import { JobRegistry } from './job-registry';
import { JobSchedulesService, type RetiredSchedule } from './job-schedules.service';
import { applicationJobScope, JOB_SCOPE, type JobScope } from './job-scope';
import { selectWorkerQueues, type QueueDefinition } from './queue-definition';
import { createQueueProcessor } from './queue-processor';

export interface JobsModuleOptions {
  queues: readonly QueueDefinition[];
  jobs: readonly AnyJobDefinition[];
  /** Jobs of areas and contributors. Their own modules provide the finders and runners. */
  registeredJobs?: readonly AnyJobDefinition[];
  /** Modules that export what the finders and runners inject. */
  imports?: ModuleMetadata['imports'];
  /** Tenants of the application. Without it, every job runs once. */
  scope?: ClassProvider<JobScope>;
  /** Queues of the previous release. Their worker stays for one release, so that nothing waiting there is lost. */
  legacyQueues?: readonly QueueDefinition[];
  retiredSchedules?: readonly RetiredSchedule[];
}

/** Workers and schedules of an application. What a process starts depends on `QUEUE_ROLE` and `QUEUE_WORKER_QUEUES`. */
@Module({})
export class JobsModule {
  static register(options: JobsModuleOptions): DynamicModule {
    const { queues, jobs, registeredJobs = [], legacyQueues = [], retiredSchedules = [] } = options;
    const registry = new JobRegistry(queues, [...jobs, ...registeredJobs]);
    const known = new Set(queues.map(({ name }) => name));
    const onlyLegacy = legacyQueues.filter(({ name }) => !known.has(name));
    const allNames = [...known, ...onlyLegacy.map(({ name }) => name)];
    const workerProviders: Provider[] = shouldRunQueueWorkers()
      ? [
          options.scope ?? { provide: JOB_SCOPE, useValue: applicationJobScope },
          JobLockService,
          JobDispatcher,
          {
            provide: JobHistoryService,
            useFactory: (...all: Queue[]) => new JobHistoryService(registry, all),
            inject: allNames.map((name) => getQueueToken(name)),
          },
          ...new Set(jobs.flatMap(({ find, run }) => (find ? [find, run] : [run]))),
          ...[...selectWorkerQueues(queues), ...onlyLegacy].map(createQueueProcessor),
        ]
      : [];
    const schedulerProviders: Provider[] = shouldRegisterRepeatableJobs()
      ? [
          {
            provide: JobSchedulesService,
            useFactory: (enqueuer: JobEnqueuer, ...legacy: Queue[]) =>
              new JobSchedulesService(registry, enqueuer, retiredSchedules, legacy),
            inject: [JobEnqueuer, ...legacyQueues.map(({ name }) => getQueueToken(name))],
          },
        ]
      : [];

    return {
      module: JobsModule,
      imports: options.imports ?? [],
      providers: [{ provide: JobRegistry, useValue: registry }, ...workerProviders, ...schedulerProviders],
      exports: [JobRegistry],
    };
  }
}
