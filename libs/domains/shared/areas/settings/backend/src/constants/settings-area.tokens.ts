import { areaApi, areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type {
  SettingsCatalog,
  SettingsNotices,
  SettingsPermissions,
  SettingsTable,
} from '../types/settings-area.types';

/** Offered like an interface, because the rule for live updates runs in a module of its own. */
export const SETTINGS_PERMISSIONS = areaApi<SettingsPermissions>('settings', 1, 'permissions');

export const SETTINGS_CATALOG = areaToken<SettingsCatalog>('settings', 'catalog');
export const SETTINGS_LIVE = areaToken('settings', 'live');
export const SETTINGS_NOTICES = areaToken<SettingsNotices>('settings', 'notices');
export const SETTINGS_TABLE = areaToken<SettingsTable>('settings', 'table');
