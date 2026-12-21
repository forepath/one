import type { ProviderSettingDefinition } from '../../../utils/provider-settings.types';

/**
 * Console settings of the Network Manager (Administration → Settings → Providers → Add-ons → Network Manager).
 * Labels are localized by the Network Manager console module; `title` / `description` are the API fallbacks.
 */
export const NETWORK_MANAGER_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_NETWORK_MANAGER_COLLECT_INTERVAL',
    type: 'integer',
    min: 60000,
    defaultValue: '900000',
    restartRequired: true,
    title: 'Network state interval (ms)',
    description: 'How often firewall and network state is collected.',
  },
  {
    key: 'BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 16,
    defaultValue: '3',
    title: 'Network state concurrency',
    description: 'Parallel network state requests.',
  },
  {
    key: 'BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 3650,
    defaultValue: '90',
    title: 'Network change history: retention (days)',
    description: 'Firewall and network changes older than this are deleted from the history.',
  },
];

const DEFAULT_COLLECT_INTERVAL_MS = 900_000;
const DEFAULT_COLLECT_CONCURRENCY = 3;
const MAX_COLLECT_CONCURRENCY = 16;
const DEFAULT_CHANGE_RETENTION_DAYS = 90;

export function networkManagerCollectIntervalMs(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseInt(env['BILLING_NETWORK_MANAGER_COLLECT_INTERVAL']?.trim() ?? '', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_COLLECT_INTERVAL_MS;
}

export function networkManagerCollectConcurrency(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseInt(env['BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY']?.trim() ?? '', 10);

  return Number.isFinite(parsed) && parsed >= 1
    ? Math.min(parsed, MAX_COLLECT_CONCURRENCY)
    : DEFAULT_COLLECT_CONCURRENCY;
}

export function networkManagerChangeRetentionMs(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number.parseInt(env['BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS']?.trim() ?? '', 10);
  const days = Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 3650) : DEFAULT_CHANGE_RETENTION_DAYS;

  return days * 86_400_000;
}
