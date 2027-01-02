import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

const DEFAULT_COLLECT_INTERVAL_MS = 900_000;
/** Administrators find all settings under Administration → Settings → Add-ons → Network. */
const PAGE = { category: addonSettingsCategory('network-manager'), group: 'Network', scope: 'tenant' } as const;
/** Values below 1 become the default, values above the limit the limit. */
const bounded =
  (fallback: number, max: number) =>
  (raw: string | undefined): number => {
    const parsed = Number.parseInt(raw?.trim() ?? '', 10);

    return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, max) : fallback;
  };

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const NETWORK_MANAGER_SETTINGS = defineSettings('network-manager', {
  collectIntervalMs: {
    ...PAGE,
    env: 'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
    type: 'integer',
    min: 60_000,
    default: String(DEFAULT_COLLECT_INTERVAL_MS),
    restartRequired: true,
    title: 'Network state interval (ms)',
    description: 'How often firewall and network state is collected.',
    // Too small values become the smallest possible interval and not the default.
    parse: (raw): number =>
      clampContributorJobIntervalMs(bounded(DEFAULT_COLLECT_INTERVAL_MS, Number.MAX_SAFE_INTEGER)(raw)),
  },
  collectConcurrency: {
    ...PAGE,
    env: 'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 16,
    default: '3',
    title: 'Network state concurrency',
    description: 'Parallel network state requests.',
    parse: (raw): number => bounded(3, 16)(raw),
  },
  changeRetentionDays: {
    ...PAGE,
    env: 'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 3650,
    default: '90',
    title: 'Network change history: retention (days)',
    description: 'Firewall and network changes older than this are deleted from the history.',
    parse: (raw): number => bounded(90, 3650)(raw),
  },
});
