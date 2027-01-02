import type { SettingStateView } from '@forepath/settings-api';

import type { SettingDraft } from '../types/setting-change.types';

/** What the field shows before somebody types: the own value, otherwise what applies. */
function toSavedValue(setting: SettingStateView): string {
  return setting.sensitive ? '' : (setting.value ?? setting.inheritedValue ?? '');
}

export function toShownValue(setting: SettingStateView, draft: SettingDraft | null): string {
  return draft?.value ?? toSavedValue(setting);
}

/** Whether there is something to save. */
export function isChanged(setting: SettingStateView, draft: SettingDraft | null): boolean {
  return !!draft && draft.value !== toSavedValue(setting);
}

/** Whether somebody else has saved a value while the person was typing. */
export function isOutdated(setting: SettingStateView, draft: SettingDraft | null): boolean {
  return !!draft && draft.version !== setting.version;
}
