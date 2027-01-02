import { localizedSettingKey } from '@decabill/platform-api';
import { OUTPUT_LANGUAGES } from '@forepath/shared/backend/util-i18n';
import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

import type { BillingSettingsCategory } from '../constants/billing-settings-categories.constants';

type SettingExtra = Partial<Omit<SettingDefinition, 'key' | 'category' | 'type' | 'scope'>>;

/** A setting with one value for all tenants. */
export function globalSetting(
  category: BillingSettingsCategory,
  key: string,
  type: SettingDefinition['type'],
  extra: SettingExtra = {},
): SettingDefinition {
  return { key, category, type, scope: 'global', ...extra };
}

/** A setting that each tenant can change for itself. */
export function tenantSetting(
  category: BillingSettingsCategory,
  key: string,
  type: SettingDefinition['type'],
  extra: SettingExtra = {},
): SettingDefinition {
  return { key, category, type, scope: 'tenant', ...extra };
}

/** One setting per language for a text on documents, for example `..._TEXT_DE`. */
export function localizedSettings(
  category: BillingSettingsCategory,
  key: string,
  type: SettingDefinition['type'],
  extra: SettingExtra = {},
): SettingDefinition[] {
  return OUTPUT_LANGUAGES.map((language) => tenantSetting(category, localizedSettingKey(key, language), type, extra));
}

export function jobInterval(key: string, defaultValue: string): SettingDefinition {
  return globalSetting('background_jobs', key, 'duration', { defaultValue, restartRequired: true });
}

export function jobBatchSize(key: string, defaultValue = '100'): SettingDefinition {
  return globalSetting('background_jobs', key, 'integer', { min: 1, defaultValue, restartRequired: true });
}
