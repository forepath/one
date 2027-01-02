import { assertRegistrationKey } from '@forepath/shared/shared/util-contributor-contract';
import type { Type } from '@nestjs/common';

/** Handler of a repeating job. The application decides what a run gets, in Decabill the tenant and the notices. */
export interface ContributorJobHandler<Context = unknown> {
  run(context: Context): Promise<void>;
}

interface JobOptions<Context> {
  run: Type<ContributorJobHandler<Context>>;
  /** Read before every run. */
  enabled?: () => boolean;
}

export type ContributorJobOptions<Context> = JobOptions<Context> &
  (
    | {
        /** Milliseconds between two runs, or a function that reads a setting. */
        every: number | (() => number);
      }
    | {
        /** Cron expression in UTC, for example `0 3 * * *`. */
        cron: string;
      }
  );

export interface ContributorJob<Context = unknown> {
  readonly key: string;
  readonly run: Type<ContributorJobHandler<Context>>;
  readonly enabled?: () => boolean;
  /** Fixed time between two runs. Undefined with a cron expression. */
  readonly intervalMs?: () => number;
  readonly cron?: string;
}

/** Repeating work: `job('collect-status', { every: collectIntervalMs, run: AntivirusCollectJob })`. */
export function job<Context>(key: string, options: ContributorJobOptions<Context>): ContributorJob<Context> {
  assertRegistrationKey(key);

  const { run, enabled } = options;

  if ('cron' in options) return { key, run, enabled, cron: options.cron };

  const { every } = options;

  return { key, run, enabled, intervalMs: typeof every === 'function' ? every : () => every };
}
