import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, jobInterval } from '../../utils/setting-definitions.utils';

export const SPOOLER_SETTINGS: readonly SettingDefinition[] = [
  globalSetting('files', 'BILLING_SPOOLER_RETENTION_DAYS', 'integer', { min: 1, max: 365, defaultValue: '7' }),
  jobInterval('SPOOLER_COORDINATOR_INTERVAL', '60000'),
];
