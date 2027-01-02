import { SETTING_DELETED_EVENT, SETTING_UPDATED_EVENT, SETTINGS_ADMIN_SCOPE } from '@decabill/platform-api';
import { event } from '@forepath/shared/backend/util-contributors';

import { SettingChangedPayload } from '../dto/platform-events.dto';

export const PLATFORM_EVENTS = [SETTING_UPDATED_EVENT, SETTING_DELETED_EVENT].map((type) =>
  event(type, { payload: SettingChangedPayload, scope: SETTINGS_ADMIN_SCOPE, webhook: true }),
);
