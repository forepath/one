import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, jobBatchSize, jobInterval } from '../../utils/setting-definitions.utils';

export const SUBSCRIPTIONS_SETTINGS: readonly SettingDefinition[] = [
  // Background jobs (coordinator intervals and batch sizes)
  jobInterval('BILLING_SCHEDULER_INTERVAL', '60000'),
  jobBatchSize('BILLING_SCHEDULER_BATCH_SIZE'),
  jobInterval('EXPIRATION_SCHEDULER_INTERVAL', '60000'),
  jobBatchSize('EXPIRATION_SCHEDULER_BATCH_SIZE'),
  jobInterval('INSTANT_CANCEL_SCHEDULER_INTERVAL', '60000'),
  jobBatchSize('INSTANT_CANCEL_SCHEDULER_BATCH_SIZE'),
  jobInterval('CONFIG_CHANGE_SCHEDULER_INTERVAL', '30000'),
  jobBatchSize('CONFIG_CHANGE_SCHEDULER_BATCH_SIZE'),
  globalSetting('background_jobs', 'CONFIG_CHANGE_PROCESSING_TIMEOUT_MS', 'integer', {
    min: 60000,
    defaultValue: '900000',
  }),
  jobInterval('REMINDER_SCHEDULER_INTERVAL', '3600000'),
  jobBatchSize('REMINDER_SCHEDULER_BATCH_SIZE'),
  globalSetting('background_jobs', 'REMINDER_DAYS', 'integer', {
    min: 1,
    max: 365,
    defaultValue: '3',
    restartRequired: true,
  }),
  jobInterval('BACKORDER_RETRY_INTERVAL_MS', '60000'),
  jobBatchSize('BACKORDER_RETRY_BATCH_SIZE'),
  jobInterval('SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL', '86400000'),
  globalSetting('background_jobs', 'BILLING_METER_COLLECT_ENABLED', 'boolean', {
    defaultValue: 'true',
    restartRequired: true,
  }),
  jobInterval('BILLING_METER_COLLECT_INTERVAL', '60000'),
  jobBatchSize('BILLING_METER_COLLECT_BATCH_SIZE', '500'),
];
