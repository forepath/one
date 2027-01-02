import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting, tenantSetting } from '../../utils/setting-definitions.utils';

export const COST_CENTERS_SETTINGS: readonly SettingDefinition[] = [
  // Cost accounting (internal controlling)
  tenantSetting('cost_centers', 'BILLING_COST_CENTER_ALLOCATION_AUTO_RUN', 'boolean', { defaultValue: 'false' }),
  globalSetting('cost_centers', 'BILLING_COST_CENTER_ALLOCATION_CRON', 'cron', {
    defaultValue: '30 3 5 * *',
    restartRequired: true,
  }),
  globalSetting('cost_centers', 'BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS', 'duration', {
    defaultValue: '300000',
    restartRequired: true,
  }),
];
