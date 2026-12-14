import type { SettingDefinition, SettingScope } from '@forepath/shared/backend/util-settings-overrides';

/**
 * Console setting declared by a provider (provisioning, DNS, payment, postal, collection) or an add-on module, built
 * in or loaded from a
 * `DYNAMIC_*` plugin. The host files it under the provider kind's category (Administration → Settings → Providers)
 * with the provider's display name as group. `title` / `description` are fallback labels for plugins (first-party
 * settings are localized in the console).
 */
export interface ProviderSettingDefinition extends Omit<SettingDefinition, 'category' | 'scope' | 'group'> {
  /** Default `tenant`: provider credentials are read per call inside the tenant context. */
  scope?: SettingScope;
  title?: string;
  description?: string;
}

/** Provider kinds with their own settings category. */
export const PROVIDER_SETTINGS_KINDS = ['provisioning', 'dns', 'payment', 'postal', 'collection', 'addon'] as const;
export type ProviderSettingsKind = (typeof PROVIDER_SETTINGS_KINDS)[number];

/** Implemented by providers that declare console settings. */
export interface ProviderWithSettings {
  readonly settings?: readonly ProviderSettingDefinition[];
}
