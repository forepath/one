import { areaApi, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { SettingsApi, SettingsStoreApi } from '../settings.api';
import type { SettingGuard } from '../types/setting-guard.types';

export const SETTINGS = areaApi<SettingsApi>('settings');

/** The saved values themselves. Only for those who keep something in the settings that no page shows. */
export const SETTINGS_STORE = areaApi<SettingsStoreApi>('settings', 1, 'store');

/** Checks a change before it is saved: `contributes: [SETTING_GUARD(BooksCurrencyGuard)]`. */
export const SETTING_GUARD = extensionPoint<SettingGuard>('settings', 'guard');
