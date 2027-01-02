import {
  CONTRIBUTOR_JOB_KEY_PATTERN,
  CONTRIBUTOR_JOB_MAX_INTERVAL_MS,
  CONTRIBUTOR_JOB_MIN_INTERVAL_MS,
  RESERVED_CONTRIBUTOR_JOB_KEYS,
} from './constants/contributor-job.constants';
import type { BillingNotificationSink } from '../notices/billing-notification-sink.types';

export type ContributorJobSource = 'addon' | 'integrated' | 'script' | 'provider';

export interface ContributorJobContext {
  tenantId: string;
  now: Date;
  source: ContributorJobSource;
  sourceKey: string;
  /**
   * Module sink bound to `sourceKey`: pass `subscriptionId` / `itemId` in the notice to reach the service owner;
   * without a target the notice goes to admins and managers. Optional: absent in tests and older hosts.
   */
  notify?: BillingNotificationSink;
}

export interface ContributorJobDefinition {
  /** Stable slug unique within `(source, sourceKey)`. */
  readonly key: string;
  /** Target period between successful runs; clamped to 15s–24h. */
  readonly intervalMs: number;
  /** Instead of the period: fixed times as a cron expression in UTC. A job that never ran starts at the next one. */
  readonly cron?: string;
  readonly isEnabled?: () => boolean;
  run(ctx: ContributorJobContext): Promise<void>;
}

export interface RegisteredContributorJob {
  source: ContributorJobSource;
  sourceKey: string;
  definition: ContributorJobDefinition;
}

export function clampContributorJobIntervalMs(intervalMs: number): number {
  if (!Number.isFinite(intervalMs)) {
    return CONTRIBUTOR_JOB_MIN_INTERVAL_MS;
  }

  const truncated = Math.trunc(intervalMs);

  if (truncated < CONTRIBUTOR_JOB_MIN_INTERVAL_MS) {
    return CONTRIBUTOR_JOB_MIN_INTERVAL_MS;
  }

  if (truncated > CONTRIBUTOR_JOB_MAX_INTERVAL_MS) {
    return CONTRIBUTOR_JOB_MAX_INTERVAL_MS;
  }

  return truncated;
}

export function sanitizeContributorJobDefinition(definition: ContributorJobDefinition): ContributorJobDefinition {
  const key = definition.key?.trim() ?? '';

  if (!CONTRIBUTOR_JOB_KEY_PATTERN.test(key)) {
    throw new Error('Invalid contributor job key');
  }

  if (RESERVED_CONTRIBUTOR_JOB_KEYS.has(key)) {
    throw new Error('Reserved contributor job key');
  }

  if (typeof definition.run !== 'function') {
    throw new Error('Contributor job run handler is required');
  }

  if (definition.isEnabled !== undefined && typeof definition.isEnabled !== 'function') {
    throw new Error('Contributor job isEnabled must be a function');
  }

  return {
    key,
    intervalMs: clampContributorJobIntervalMs(definition.intervalMs),
    ...(definition.cron ? { cron: definition.cron } : {}),
    isEnabled: definition.isEnabled,
    run: definition.run,
  };
}
