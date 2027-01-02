import type { SettingDeclaration } from '@forepath/settings-api';

/** A setting as a provider declares it. Without a scope every tenant can have its own value. */
export interface ProviderSetting extends Omit<SettingDeclaration, 'category' | 'scope' | 'group'> {
  scope?: SettingDeclaration['scope'];
}

/** One provider or add-on that has settings of its own. */
export interface ProviderSettingsSource {
  /** Such as `dns` or `payment`. Each kind is a category of the settings page. */
  kind: string;
  /** Name of the provider: heading on the page. */
  group: string;
  /** Only for the kind `addon`: every add-on has its own category. */
  moduleKey?: string;
  settings: readonly ProviderSetting[] | undefined;
}
