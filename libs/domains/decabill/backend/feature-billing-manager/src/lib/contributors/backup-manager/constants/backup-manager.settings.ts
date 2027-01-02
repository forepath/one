import type { ProviderSettingDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { isValidTimezone } from '../utils/backup-schedule.utils';

const DEFAULT_TIMEZONE = 'Europe/Berlin';

/** Console settings of the Backups add-on (Administration → Settings → Add-ons → Backups). */
export const BACKUP_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_BACKUPS_INTERVAL',
    type: 'integer',
    min: 15_000,
    max: 600_000,
    defaultValue: '30000',
    restartRequired: true,
    title: 'Backup worker interval (ms)',
    description: 'How often due backups are started and running ones are checked.',
  },
  {
    key: 'BILLING_BACKUPS_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    defaultValue: '5',
    title: 'Backup worker concurrency',
    description: 'Servers contacted in parallel.',
  },
  {
    key: 'BILLING_BACKUPS_TIMEZONE',
    type: 'string',
    maxLength: 64,
    pattern: '^[A-Za-z0-9_+/-]{1,64}$',
    defaultValue: DEFAULT_TIMEZONE,
    title: 'Time zone of automatic plans',
    description: 'IANA time zone of the nightly plan every service starts with.',
  },
  {
    key: 'BILLING_BACKUPS_MAX_HOURS',
    type: 'integer',
    min: 1,
    max: 168,
    defaultValue: '24',
    title: 'Longest run (hours)',
    description: 'Backups and restores that take longer are stopped.',
  },
  {
    key: 'BILLING_BACKUPS_HISTORY_DAYS',
    type: 'integer',
    min: 7,
    max: 730,
    defaultValue: '90',
    title: 'Failed runs: retention (days)',
    description: 'Failed and canceled runs older than this leave the history.',
  },
  {
    key: 'BILLING_BACKUPS_SAFETY_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    defaultValue: '14',
    title: 'Safety backups: retention (days)',
    description: 'How long the backup made before a restore stays on the target.',
  },
];

function integer(key: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(process.env[key]?.trim() ?? '', 10);

  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export const backupIntervalMs = () => integer('BILLING_BACKUPS_INTERVAL', 30_000, 15_000, 600_000);
export const backupConcurrency = () => integer('BILLING_BACKUPS_CONCURRENCY', 5, 1, 64);
export const backupMaxHours = () => integer('BILLING_BACKUPS_MAX_HOURS', 24, 1, 168);
export const backupHistoryDays = () => integer('BILLING_BACKUPS_HISTORY_DAYS', 90, 7, 730);
export const backupSafetyDays = () => integer('BILLING_BACKUPS_SAFETY_DAYS', 14, 1, 365);

export function backupTimezone(): string {
  const value = process.env['BILLING_BACKUPS_TIMEZONE']?.trim();

  return value && isValidTimezone(value) ? value : DEFAULT_TIMEZONE;
}
