import type { ProviderSettingDefinition } from '../../../utils/provider-settings.types';

/**
 * Console settings of the Update Manager (Administration → Settings → Providers → Add-ons → Update Manager). Labels are
 * localized by the Update Manager console module; `title` / `description` are the API fallbacks.
 */
export const UPDATE_MANAGER_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_UPDATE_MANAGER_CHECK_INTERVAL',
    type: 'integer',
    min: 60_000,
    defaultValue: '21600000',
    restartRequired: true,
    title: 'Update check interval (ms)',
    description: 'How often pending updates, held packages and reboot needs are read from the servers.',
  },
  {
    key: 'BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    defaultValue: '3',
    title: 'Update check concurrency',
    description: 'Servers checked in parallel.',
  },
  {
    key: 'BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    defaultValue: '90',
    title: 'Update task history: retention (days)',
    description: 'Finished update tasks (and their output on the servers) older than this are deleted.',
  },
];

export const DEFAULT_UPDATE_MANAGER_CHECK_INTERVAL_MS = 21_600_000;
const DEFAULT_CHECK_CONCURRENCY = 3;
const MAX_CHECK_CONCURRENCY = 64;
const DEFAULT_RUN_RETENTION_DAYS = 90;

export function updateManagerCheckIntervalMs(): number {
  return parsePositiveInt(process.env.BILLING_UPDATE_MANAGER_CHECK_INTERVAL, DEFAULT_UPDATE_MANAGER_CHECK_INTERVAL_MS);
}

export function updateManagerCheckConcurrency(): number {
  return Math.min(
    parsePositiveInt(process.env.BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY, DEFAULT_CHECK_CONCURRENCY),
    MAX_CHECK_CONCURRENCY,
  );
}

export function updateManagerRunRetentionDays(): number {
  return Math.min(
    parsePositiveInt(process.env.BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS, DEFAULT_RUN_RETENTION_DAYS),
    365,
  );
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw?.trim() ?? '', 10);

  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}
