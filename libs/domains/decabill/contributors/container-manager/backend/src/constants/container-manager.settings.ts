import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

const DEFAULT_COLLECT_INTERVAL_MS = 60_000;
/** Administrators find all settings under Administration → Settings → Add-ons → Containers. */
const PAGE = { category: addonSettingsCategory('container-manager'), group: 'Containers', scope: 'tenant' } as const;
/** Values below 1 become the default, values above the limit the limit. */
const bounded =
  (fallback: number, max: number) =>
  (raw: string | undefined): number => {
    const parsed = Number.parseInt(raw?.trim() ?? '', 10);

    return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, max) : fallback;
  };

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const CONTAINER_MANAGER_SETTINGS = defineSettings('container-manager', {
  collectIntervalMs: {
    ...PAGE,
    env: 'BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL',
    type: 'integer',
    min: 1000,
    default: String(DEFAULT_COLLECT_INTERVAL_MS),
    restartRequired: true,
    title: 'Container usage interval (ms)',
    description: 'How often container usage is collected.',
    // Too small values become the smallest possible interval and not the default.
    parse: (raw): number => {
      const parsed = Number.parseInt(raw?.trim() ?? '', 10);

      return clampContributorJobIntervalMs(Number.isFinite(parsed) ? parsed : DEFAULT_COLLECT_INTERVAL_MS);
    },
  },
  collectConcurrency: {
    ...PAGE,
    env: 'BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    default: '3',
    title: 'Container usage concurrency',
    description: 'Parallel container usage requests.',
    // More than 16 can be entered, but is not used.
    parse: (raw): number => bounded(3, 16)(raw),
  },
  statsRetentionDays: {
    ...PAGE,
    env: 'BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    default: '30',
    title: 'Container usage history: retention (days)',
    description: 'Container usage samples older than this are deleted.',
    parse: (raw): number => bounded(30, 365)(raw),
  },
});
