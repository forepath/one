import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { isValidTimezone } from '../utils/backup-schedule.utils';

const DEFAULT_TIMEZONE = 'Europe/Berlin';
/** Administrators find all settings under Administration → Settings → Add-ons → Backups. */
const PAGE = { category: addonSettingsCategory('backup-manager'), group: 'Backups', scope: 'tenant' } as const;
/** Whole numbers stay inside the limits, everything else becomes the default. */
const bounded =
  (fallback: number, min: number, max: number) =>
  (raw: string | undefined): number => {
    const value = Number.parseInt(raw?.trim() ?? '', 10);

    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const BACKUP_SETTINGS = defineSettings('backup-manager', {
  intervalMs: {
    ...PAGE,
    env: 'BILLING_BACKUPS_INTERVAL',
    type: 'integer',
    min: 15_000,
    max: 600_000,
    default: '30000',
    restartRequired: true,
    title: 'Backup worker interval (ms)',
    description: 'How often due backups are started and running ones are checked.',
    parse: (raw): number => clampContributorJobIntervalMs(bounded(30_000, 15_000, 600_000)(raw)),
  },
  concurrency: {
    ...PAGE,
    env: 'BILLING_BACKUPS_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    default: '5',
    title: 'Backup worker concurrency',
    description: 'Servers contacted in parallel.',
    parse: (raw): number => bounded(5, 1, 64)(raw),
  },
  timezone: {
    ...PAGE,
    env: 'BILLING_BACKUPS_TIMEZONE',
    type: 'string',
    maxLength: 64,
    pattern: '^[A-Za-z0-9_+/-]{1,64}$',
    default: DEFAULT_TIMEZONE,
    title: 'Time zone of automatic plans',
    description: 'IANA time zone of the nightly plan every service starts with.',
    parse: (raw): string => {
      const value = raw?.trim();

      return value && isValidTimezone(value) ? value : DEFAULT_TIMEZONE;
    },
  },
  maxHours: {
    ...PAGE,
    env: 'BILLING_BACKUPS_MAX_HOURS',
    type: 'integer',
    min: 1,
    max: 168,
    default: '24',
    title: 'Longest run (hours)',
    description: 'Backups and restores that take longer are stopped.',
    parse: (raw): number => bounded(24, 1, 168)(raw),
  },
  historyDays: {
    ...PAGE,
    env: 'BILLING_BACKUPS_HISTORY_DAYS',
    type: 'integer',
    min: 7,
    max: 730,
    default: '90',
    title: 'Failed runs: retention (days)',
    description: 'Failed and canceled runs older than this leave the history.',
    parse: (raw): number => bounded(90, 7, 730)(raw),
  },
  safetyDays: {
    ...PAGE,
    env: 'BILLING_BACKUPS_SAFETY_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    default: '14',
    title: 'Safety backups: retention (days)',
    description: 'How long the backup made before a restore stays on the target.',
    parse: (raw): number => bounded(14, 1, 365)(raw),
  },
});
