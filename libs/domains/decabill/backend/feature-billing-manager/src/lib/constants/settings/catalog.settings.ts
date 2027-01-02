import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting } from '../../utils/setting-definitions.utils';

export const CATALOG_SETTINGS: readonly SettingDefinition[] = [
  // Automatic daily price recalculation
  globalSetting('price_recalc', 'BILLING_PRICE_RECALC_ENABLED', 'boolean', {
    defaultValue: 'true',
    restartRequired: true,
  }),
  globalSetting('price_recalc', 'BILLING_PRICE_RECALC_CRON', 'cron', {
    defaultValue: '0 0 * * *',
    restartRequired: true,
  }),
  globalSetting('price_recalc', 'BILLING_PRICE_RECALC_TIMEZONE', 'timezone', {
    defaultValue: 'Europe/Berlin',
    restartRequired: true,
  }),
];
