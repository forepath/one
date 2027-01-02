import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, jobBatchSize, jobInterval } from '../../utils/setting-definitions.utils';

export const PROVISIONING_SETTINGS: readonly SettingDefinition[] = [
  // Provisioning
  globalSetting('provisioning', 'LETS_ENCRYPT_EMAIL', 'email'),
  globalSetting('provisioning', 'BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS', 'integer', {
    min: 1000,
    defaultValue: '120000',
  }),
  globalSetting('provisioning', 'BILLING_PUBLIC_API_URL', 'url', { httpsOnly: true }),
  globalSetting('provisioning', 'BILLING_SCRIPT_REMOTE_DELIVERY', 'boolean', { defaultValue: 'true' }),
  globalSetting('provisioning', 'BILLING_SCRIPT_PAYLOAD_TTL_MINUTES', 'integer', {
    min: 5,
    max: 1440,
    defaultValue: '60',
  }),
  jobInterval('PROVISIONING_SCHEDULER_INTERVAL', '30000'),
  jobBatchSize('PROVISIONING_SCHEDULER_BATCH_SIZE'),
  jobInterval('SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL', '300000'),
  jobInterval('SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL', '60000'),
  jobInterval('BILLING_ADDON_METRICS_COLLECT_INTERVAL', '300000'),
  globalSetting('background_jobs', 'BILLING_ADDON_METRICS_RETENTION_DAYS', 'integer', {
    min: 1,
    max: 365,
    defaultValue: '30',
  }),
  globalSetting('background_jobs', 'BILLING_CONTRIBUTOR_COLLECT_ENABLED', 'boolean', {
    defaultValue: 'true',
    restartRequired: true,
  }),
  jobInterval('BILLING_CONTRIBUTOR_COLLECT_INTERVAL', '30000'),
  globalSetting('background_jobs', 'STATUS_POLL_INTERVAL', 'integer', {
    min: 1000,
    defaultValue: '15000',
    restartRequired: true,
  }),
];
