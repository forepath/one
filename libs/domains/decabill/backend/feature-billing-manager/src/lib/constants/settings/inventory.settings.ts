import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting } from '../../utils/setting-definitions.utils';

export const INVENTORY_SETTINGS: readonly SettingDefinition[] = [
  globalSetting('background_jobs', 'INVENTORY_REQUESTS_POLL_INTERVAL', 'integer', {
    min: 5000,
    max: 120000,
    defaultValue: '15000',
    restartRequired: true,
  }),
];
