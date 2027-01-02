import type { SettingsOverviewResponse, SettingStateView } from '@forepath/settings-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { SettingChange, SettingDraft, SettingsTarget } from '../../types/setting-change.types';

export const SettingsActions = createActionGroup({
  source: 'Settings',
  events: {
    /** Starts over, without what was typed. */
    'Load Settings': props<{ target: SettingsTarget | null }>(),
    /** Loads again in the background and keeps what was typed. */
    'Refresh Settings': emptyProps(),
    'Load Settings Success': props<{ overview: SettingsOverviewResponse }>(),
    'Load Settings Failure': props<{ error: string }>(),
    /** `null` forgets what was typed. */
    'Edit Setting': props<{ key: string; draft: SettingDraft | null }>(),
    'Refuse Input': props<{ key: string; error: string }>(),
    'Change Setting': props<{ change: SettingChange }>(),
    'Change Setting Success': props<{ change: SettingChange; setting: SettingStateView }>(),
    'Change Setting Failure': props<{ change: SettingChange; error: string }>(),
    /** Somebody else was faster. */
    'Change Setting Conflict': props<{ change: SettingChange; current: SettingStateView }>(),
    'Close Conflict': emptyProps(),
  },
});
