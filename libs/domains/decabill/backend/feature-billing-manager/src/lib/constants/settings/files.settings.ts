import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting } from '../../utils/setting-definitions.utils';

export const FILES_SETTINGS: readonly SettingDefinition[] = [
  // Files
  globalSetting('files', 'BILLING_SKIP_FILE_CACHE', 'boolean', { defaultValue: 'false' }),
];
