import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import { globalSetting } from '../../utils/setting-definitions.utils';

export const PROJECTS_SETTINGS: readonly SettingDefinition[] = [
  globalSetting('files', 'DECABILL_TICKET_ATTACHMENT_MAX_BYTES', 'integer', {
    min: 1024,
    defaultValue: '26214400',
    restartRequired: true,
  }),
];
