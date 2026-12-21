import type { ProviderSettingDefinition } from '../../../utils/provider-settings.types';

/**
 * Console settings of the Antivirus add-on (Administration → Settings → Providers → Add-ons → Antivirus). Labels are
 * localized by the Antivirus console module; `title` / `description` are the API fallbacks.
 */
export const ANTIVIRUS_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_ANTIVIRUS_COLLECT_INTERVAL',
    type: 'integer',
    min: 15000,
    defaultValue: '300000',
    restartRequired: true,
    title: 'Antivirus status interval (ms)',
    description: 'How often signature status and scan results are collected from the servers.',
  },
  {
    key: 'BILLING_ANTIVIRUS_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    defaultValue: '3',
    title: 'Antivirus status concurrency',
    description: 'Parallel status requests.',
  },
  {
    key: 'BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    defaultValue: '90',
    title: 'Scan history: retention (days)',
    description: 'Scans (with their findings) older than this are deleted, on the servers as well.',
  },
  {
    key: 'BILLING_ANTIVIRUS_DATABASE_MIRROR',
    type: 'url',
    httpsOnly: true,
    maxLength: 512,
    // Host and optional path only: no credentials, query, fragment or characters a config line could not hold.
    pattern: '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]*)?$',
    title: 'Signature mirror (optional)',
    description:
      'HTTPS URL of a private ClamAV database mirror (freshclam PrivateMirror). Empty: the official ClamAV mirror.',
  },
];
