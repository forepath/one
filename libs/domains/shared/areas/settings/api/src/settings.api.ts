import type { SettingDeclaration, SettingOverride } from './types/settings.types';

/** Settings that administrators change in the console. Services read the values with `defineSettings`. */
export interface SettingsApi {
  /** Reads the saved values now. Otherwise a change of another process arrives with the next interval. */
  refresh(): Promise<void>;
  /** For settings that are only known after the start. Known keys are skipped. Returns the keys that were added. */
  addDefinitions(definitions: readonly SettingDeclaration[]): Promise<string[]>;
}

export interface SettingsStoreApi {
  listAll(): Promise<SettingOverride[]>;
  upsert(override: SettingOverride, updatedByUserId?: string | null): Promise<void>;
  /** Returns whether there was a value. */
  remove(scopeKey: string, settingKey: string): Promise<boolean>;
}
