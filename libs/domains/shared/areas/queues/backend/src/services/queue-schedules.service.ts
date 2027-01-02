import type { QueueSchedule, QueueScheduleRun } from '@forepath/queues-api';
import {
  type AnyJobDefinition,
  JobEnqueuer,
  JobRegistry,
  scheduledJobOf,
  type ScheduleRun,
  ScheduleRunsStore,
} from '@forepath/shared/backend/util-queue';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { JobSchedulerJson } from 'bullmq';

import type { QueueAction } from '../types/queues-area.types';
import { cleanErrorText } from '../utils/clean-error-text.utils';

function toSchedule(definition: AnyJobDefinition, scheduler?: JobSchedulerJson, run?: ScheduleRun): QueueSchedule {
  return {
    name: definition.name,
    queue: scheduledJobOf(definition).queue,
    isEnabled: !!scheduler,
    everyMs: Number(scheduler?.every) || null,
    pattern: scheduler?.pattern ?? null,
    timezone: scheduler?.tz ?? null,
    lastRun: run ? toRun(run) : null,
    nextRunAt: scheduler?.next ? new Date(scheduler.next).toISOString() : null,
  };
}

function toRun({ startedAt, finishedAt, result, error }: ScheduleRun): QueueScheduleRun {
  return { startedAt, finishedAt, result, error: cleanErrorText(error) };
}

/** When the schedules run, and how the last run ended. */
@Injectable()
export class QueueSchedulesService {
  constructor(
    private readonly enqueuer: JobEnqueuer,
    private readonly registry: JobRegistry,
    private readonly runs: ScheduleRunsStore,
  ) {}

  async list(): Promise<QueueSchedule[]> {
    const definitions = this.registry.scheduled();
    const [registered, runs] = await Promise.all([
      this.readRegistered(definitions),
      this.runs.read(definitions.map(({ scheduleId }) => scheduleId)),
    ]);

    return definitions
      .map((definition) =>
        toSchedule(definition, registered.get(definition.scheduleId), runs.get(definition.scheduleId)),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async runNow(name: string, administrator: string): Promise<QueueAction> {
    const definition = this.registry.scheduled().find((candidate) => candidate.name === name);

    if (!definition) throw new NotFoundException('There is no such schedule');

    if (!(await this.readRegistered([definition])).has(definition.scheduleId)) {
      throw new ConflictException('The schedule is switched off');
    }

    const job = await this.enqueuer.runScheduleNow(definition);

    await job?.log(`Started by ${administrator} at ${new Date().toISOString()}`);

    return { kind: 'run-schedule', queue: scheduledJobOf(definition).queue, jobName: name, jobId: String(job?.id) };
  }

  /** Asks the queues and not the settings: what is registered there is what really runs. */
  private async readRegistered(definitions: readonly AnyJobDefinition[]): Promise<Map<string, JobSchedulerJson>> {
    const queues = new Set(definitions.map((definition) => scheduledJobOf(definition).queue));
    const schedulers = await Promise.all(
      [...queues].map((name) => this.enqueuer.queue(name).getJobSchedulers(0, -1, true)),
    );

    return new Map(schedulers.flat().map((scheduler) => [scheduler.key, scheduler]));
  }
}
