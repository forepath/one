import { addonSettingsCategory, clampContributorJobIntervalMs } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

const DEFAULT_COLLECT_INTERVAL_MS = 300_000;
/** Administrators find all settings under Administration → Settings → Add-ons → Antivirus. */
const PAGE = { category: addonSettingsCategory('antivirus'), group: 'Antivirus', scope: 'tenant' } as const;

/** The console translates the labels. The texts here are for the API and for other consoles. */
export const ANTIVIRUS_SETTINGS = defineSettings('antivirus', {
  collectIntervalMs: {
    ...PAGE,
    env: 'BILLING_ANTIVIRUS_COLLECT_INTERVAL',
    type: 'integer',
    min: 15_000,
    default: String(DEFAULT_COLLECT_INTERVAL_MS),
    restartRequired: true,
    title: 'Antivirus status interval (ms)',
    description: 'How often signature status and scan results are collected from the servers.',
    // Too small values become the smallest possible interval and not the default.
    parse: (raw): number => {
      const parsed = Number.parseInt(raw ?? '', 10);

      return clampContributorJobIntervalMs(Number.isFinite(parsed) ? parsed : DEFAULT_COLLECT_INTERVAL_MS);
    },
  },
  collectConcurrency: {
    ...PAGE,
    env: 'BILLING_ANTIVIRUS_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    default: 3,
    title: 'Antivirus status concurrency',
    description: 'Parallel status requests.',
  },
  scanRetentionDays: {
    ...PAGE,
    env: 'BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    default: 90,
    title: 'Scan history: retention (days)',
    description: 'Scans (with their findings) older than this are deleted, on the servers as well.',
  },
  databaseMirror: {
    ...PAGE,
    env: 'BILLING_ANTIVIRUS_DATABASE_MIRROR',
    type: 'url',
    httpsOnly: true,
    maxLength: 512,
    // Host and optional path only: no credentials, query, fragment or characters a config line could not hold.
    pattern: '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]*)?$',
    title: 'Signature mirror (optional)',
    description:
      'HTTPS URL of a private ClamAV database mirror (freshclam PrivateMirror). Empty: the official ClamAV mirror.',
  },
});
