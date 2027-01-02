import type { SettingsLevel } from '@forepath/settings-api';

export interface SettingsTarget {
  level: SettingsLevel;
  /** Only at the level of one tenant. */
  tenantId?: string | null;
}

/** What somebody has typed and not saved yet. */
export interface SettingDraft {
  value: string;
  /** Version of the setting when the person started. */
  version: string;
}

export interface SettingChange {
  key: string;
  /** `null` removes the own value of the level. */
  value: string | null;
  /** Version that the person has seen. */
  version: string;
  target: SettingsTarget;
}
