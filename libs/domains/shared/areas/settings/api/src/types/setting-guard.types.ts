import type { SettingsLevel } from './settings.types';

export interface SettingChange {
  key: string;
  level: SettingsLevel;
  /** Only at the level of one tenant. */
  tenantId: string | undefined;
  /** `null` when the own value is removed. */
  value: string | null;
}

export interface SettingGuard {
  readonly keys: ReadonlySet<string>;
  /** Throws if the change is not possible. The value is not checked yet. */
  assertChange(change: SettingChange): void | Promise<void>;
}
