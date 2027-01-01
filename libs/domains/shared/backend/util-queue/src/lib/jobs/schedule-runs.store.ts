import { createKeyValueClient, type KeyValueClient } from '@forepath/shared/backend/util-redis-cache';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { readRedisConnectionConfig } from '../queue-connection.config';

/** The last run of a schedule. Jobs disappear with their history, but a yearly schedule still has a last run. */
export interface ScheduleRun {
  startedAt: string;
  finishedAt: string;
  result: 'completed' | 'failed';
  error?: string;
}

/** Longer than the longest time between two runs. */
const KEEP_SECONDS = 400 * 24 * 60 * 60;
const MAX_ERROR_LENGTH = 1_000;

@Injectable()
export class ScheduleRunsStore implements OnModuleDestroy {
  private readonly logger = new Logger(ScheduleRunsStore.name);
  private readonly config = readRedisConnectionConfig();
  private client: Promise<KeyValueClient> | null = null;

  /** Never fails: a missing entry must not turn a successful job into a failed one. */
  async record(scheduleId: string, run: ScheduleRun): Promise<void> {
    await this.use(async (client) => {
      const error = run.error?.slice(0, MAX_ERROR_LENGTH);

      await client.set(this.key(scheduleId), JSON.stringify({ ...run, ...(error ? { error } : {}) }), KEEP_SECONDS);
    });
  }

  async read(scheduleIds: readonly string[]): Promise<ReadonlyMap<string, ScheduleRun>> {
    const runs = new Map<string, ScheduleRun>();

    if (scheduleIds.length === 0) return runs;

    await this.use(async (client) => {
      const values = await client.mget(scheduleIds.map((id) => this.key(id)));

      values.forEach((value, index) => {
        if (value) runs.set(scheduleIds[index], JSON.parse(value) as ScheduleRun);
      });
    });

    return runs;
  }

  async onModuleDestroy(): Promise<void> {
    const client = this.client;

    this.client = null;
    await client?.then((connected) => connected.close()).catch(() => undefined);
  }

  private key(scheduleId: string): string {
    return `${this.config.keyPrefix}:schedule-runs:${scheduleId}`;
  }

  private async use(work: (client: KeyValueClient) => Promise<void>): Promise<void> {
    try {
      await work(await this.connect());
    } catch (error) {
      this.logger.warn(`The last runs of the schedules are not available: ${(error as Error).message}`);
    }
  }

  private connect(): Promise<KeyValueClient> {
    this.client ??= (async () => {
      const client = createKeyValueClient({ config: this.config, clientName: 'forepath-schedule-runs' });

      await client.connect();

      return client;
    })().catch((error: Error) => {
      this.client = null;
      throw error;
    });

    return this.client;
  }
}
