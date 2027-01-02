import type { SettingStateView } from '@forepath/settings-api';

import type { SettingsTarget } from './setting-change.types';

export interface SettingsCategoryView {
  id: string;
  label: string;
  section: string | null;
  icon: string | null;
  groups: SettingsGroupView[];
  count: number;
}

export interface SettingsGroupView {
  /** `null` for settings without a group, and where the category says it all. */
  heading: string | null;
  settings: SettingStateView[];
}

export interface SettingsLevelOption {
  id: string;
  target: SettingsTarget;
  label: string;
  description: string;
}
