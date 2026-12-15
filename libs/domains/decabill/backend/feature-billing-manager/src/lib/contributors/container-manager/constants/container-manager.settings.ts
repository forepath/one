import type { ProviderSettingDefinition } from '../../../utils/provider-settings.types';

/**
 * Console settings of the Container Manager (Administration → Settings → Providers → Add-ons → Container Manager).
 * Labels are localized by the Container Manager console module; `title` / `description` are the API fallbacks.
 */
export const CONTAINER_MANAGER_SETTINGS: readonly ProviderSettingDefinition[] = [
  {
    key: 'BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL',
    type: 'integer',
    min: 1000,
    defaultValue: '60000',
    restartRequired: true,
    title: 'Container usage interval (ms)',
    description: 'How often container usage is collected.',
  },
  {
    key: 'BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY',
    type: 'integer',
    min: 1,
    max: 64,
    defaultValue: '3',
    title: 'Container usage concurrency',
    description: 'Parallel container usage requests.',
  },
  {
    key: 'BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS',
    type: 'integer',
    min: 1,
    max: 365,
    defaultValue: '30',
    title: 'Container usage history: retention (days)',
    description: 'Container usage samples older than this are deleted.',
  },
];
