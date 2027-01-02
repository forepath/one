import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting } from '../../utils/setting-definitions.utils';

export const UPDATES_SETTINGS: readonly SettingDefinition[] = [
  globalSetting('background_jobs', 'UPDATE_CHECK_CRON', 'cron', { restartRequired: true }),
  globalSetting('background_jobs', 'UPDATE_CHECK_TIMEZONE', 'timezone', {
    defaultValue: 'Europe/Berlin',
    restartRequired: true,
  }),
];
