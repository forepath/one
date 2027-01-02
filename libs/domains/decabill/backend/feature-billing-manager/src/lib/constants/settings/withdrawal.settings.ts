import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { jobBatchSize, jobInterval, tenantSetting } from '../../utils/setting-definitions.utils';

export const WITHDRAWAL_SETTINGS: readonly SettingDefinition[] = [
  // Withdrawal
  tenantSetting('withdrawal', 'BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS', 'integer', {
    min: 0,
    max: 365,
    defaultValue: '14',
  }),
  tenantSetting('withdrawal', 'PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS', 'integer', {
    min: 1,
    max: 720,
    defaultValue: '48',
  }),
  jobInterval('WITHDRAWAL_SCHEDULER_INTERVAL', '60000'),
  jobBatchSize('WITHDRAWAL_SCHEDULER_BATCH_SIZE'),
];
