import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';

import {
  registerRepeatableCoordinatorJob,
  removeRepeatableCoordinatorJob,
} from '../register-repeatable-coordinator-job';

import { parseDurationMs, toMs } from './duration.utils';
import type { AnyJobDefinition, JobSchedule } from './job-definition';
import { JobEnqueuer } from './job-enqueuer.service';
import { JobRegistry } from './job-registry';

/** A schedule of an earlier release that must not fire any more. */
export interface RetiredSchedule {
  name: string;
  scheduleId: string;
}

export type ResolvedSchedule = { everyMs: number } | { pattern: string; tz?: string };

/** The time plan with its settings applied, or undefined when it is switched off. */
export function resolveSchedule(
  schedule: JobSchedule,
  env: NodeJS.ProcessEnv = process.env,
): ResolvedSchedule | undefined {
  if (schedule.enabled && !schedule.enabled()) {
    return undefined;
  }

  const raw = schedule.setting ? env[schedule.setting]?.trim() : undefined;

  if ('cron' in schedule) {
    const tz = (schedule.tzSetting ? env[schedule.tzSetting]?.trim() : undefined) || schedule.tz;

    return { pattern: raw || schedule.cron, ...(tz ? { tz } : {}) };
  }

  const own = raw ? (parseDurationMs(raw) ?? (/^-\d/.test(raw) ? 0 : undefined)) : undefined;

  if (own !== undefined && own <= 0 && schedule.zeroDisables) {
    return undefined;
  }

  return { everyMs: own && own > 0 ? own : toMs(schedule.every) };
}

/** Queue and job name a schedule starts: the finder, or the work itself when there is nothing to find. */
export function scheduledJobOf(definition: AnyJobDefinition): { queue: string; jobName: string } {
  return definition.handsOut
    ? { queue: definition.coordinatorQueue, jobName: definition.coordinatorName }
    : { queue: definition.queue, jobName: definition.unitName };
}

/** Registers the schedules of all jobs when the scheduler starts, and removes those that are switched off or retired. */
@Injectable()
export class JobSchedulesService implements OnModuleInit {
  private readonly logger = new Logger(JobSchedulesService.name);

  constructor(
    private readonly registry: JobRegistry,
    private readonly enqueuer: JobEnqueuer,
    private readonly retired: readonly RetiredSchedule[],
    private readonly legacyQueues: readonly Queue[],
  ) {}

  async onModuleInit(): Promise<void> {
    await this.emptyLegacySchedules();

    for (const definition of this.registry.scheduled()) {
      await this.register(definition);
    }
  }

  private async register(definition: AnyJobDefinition): Promise<void> {
    const schedule = resolveSchedule(definition.schedule as JobSchedule);
    const { queue: queueName, jobName } = scheduledJobOf(definition);
    const queue = this.enqueuer.queue(queueName);

    if (!schedule) {
      await removeRepeatableCoordinatorJob(queue, jobName, definition.scheduleId);
      this.logger.log(`Schedule ${definition.scheduleId} is switched off`);

      return;
    }

    await registerRepeatableCoordinatorJob({
      queue,
      name: jobName,
      coordinatorJobId: definition.scheduleId,
      ...schedule,
    });
    this.logger.log(
      `Registered schedule ${jobName} in ${queueName}: ${'pattern' in schedule ? `cron ${schedule.pattern}` : `every ${schedule.everyMs}ms`}`,
    );
  }

  /** Schedules moved to other queues: the old entries would otherwise start everything twice. */
  private async emptyLegacySchedules(): Promise<void> {
    const moved: RetiredSchedule[] = this.registry
      .scheduled()
      .map((definition) => ({ name: scheduledJobOf(definition).jobName, scheduleId: definition.scheduleId }));
    const stay = new Set(
      this.registry.scheduled().map((definition) => `${scheduledJobOf(definition).queue}/${definition.scheduleId}`),
    );

    for (const legacy of this.legacyQueues) {
      for (const { name, scheduleId } of [...this.retired, ...moved]) {
        if (!stay.has(`${legacy.name}/${scheduleId}`)) {
          await removeRepeatableCoordinatorJob(legacy, name, scheduleId);
        }
      }
    }
  }
}
