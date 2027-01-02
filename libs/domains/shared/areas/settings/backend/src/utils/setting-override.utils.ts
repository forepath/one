import { NO_OVERRIDE_VERSION, type SettingOverride } from '@forepath/settings-api';
import { GLOBAL_SETTINGS_SCOPE } from '@forepath/shared/backend/util-settings-overrides';
import { versionOf } from '@forepath/shared/backend/util-versions';

/** A row of the product's table. Products without tenants have no scope. */
export function toSettingOverride(row: { scopeKey?: string; settingKey: string; value: string }): SettingOverride {
  return { scopeKey: row.scopeKey ?? GLOBAL_SETTINGS_SCOPE, settingKey: row.settingKey, value: row.value };
}

/** Changes with the value. Nobody can guess a secret from it. */
export function toSettingVersion(overrides: readonly SettingOverride[], scopeKey: string, settingKey: string): string {
  const override = overrides.find((entry) => entry.scopeKey === scopeKey && entry.settingKey === settingKey);

  return override ? versionOf('setting', [scopeKey, settingKey, override.value]) : NO_OVERRIDE_VERSION;
}
