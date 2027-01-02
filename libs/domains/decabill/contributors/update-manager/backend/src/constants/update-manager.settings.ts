import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

const DEFAULT_CHECK_INTERVAL_MS = 21_600_000;
/** Administrators find all settings under Administration → Settings → Add-ons → Updates. */
const PAGE = { category: addonSettingsCategory('update-manager'), group: 'Updates', scope: 'tenant' } as const;

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const UPDATE_MANAGER_SETTINGS = defineSettings('update-manager', {
  checkIntervalMs: {
    ...PAGE,
    env: 'BILLING_UPDATE_MANAGER_CHECK_INTERVAL',
    type: 'integer',
    min: 60_000,
    default: String(DEFAULT_CHECK_INTERVAL_MS),
    restartRequired: true,
    title: 'Update check interval (ms)',
    description: 'How often pending updates, held packages and reboot needs are read from the servers.',
    // Too small values become the smallest possible interval and not the default.
    parse: (raw): number => {
      const parsed = Number.parseInt(raw ?? '', 10);

      return clampContributorJobIntervalMs(Number.isFinite(parsed) && parsed >= 1 ? parsed : DEFAULT_CHECK_INTERVAL_MS);
    },
  },
  checkConcurrency: {
    ...PAGE,
    env: 'BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    default: 3,
    title: 'Update check concurrency',
    description: 'Servers checked in parallel.',
  },
  runRetentionDays: {
    ...PAGE,
    env: 'BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    default: 90,
    title: 'Update task history: retention (days)',
    description: 'Finished update tasks (and their output on the servers) older than this are deleted.',
  },
});
