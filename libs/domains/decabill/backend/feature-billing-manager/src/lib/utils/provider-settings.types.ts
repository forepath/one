import type { SettingDefinition, SettingScope } from '@forepath/shared/backend/util-settings-overrides';

/**
 * Console setting declared by a provider (provisioning, DNS, payment, postal, collection) or an add-on module, built
 * in or loaded from a `DYNAMIC_*` plugin. The host files provider settings under the provider kind's category
 * (Administration → Settings → Providers) with the provider's display name as group, and add-on settings under one
 * category per module (Administration → Settings → Add-ons → <module display name>). `title` / `description` are
 * fallback labels for plugins (first-party settings are localized in the console).
 */
export interface ProviderSettingDefinition extends Omit<SettingDefinition, 'category' | 'scope' | 'group'> {
  /** Default `tenant`: provider credentials are read per call inside the tenant context. */
  scope?: SettingScope;
  title?: string;
  description?: string;
}

/** Provider kinds with their own settings category (`addon`: one category per module, see {@link addonSettingsCategory}). */
export const PROVIDER_SETTINGS_KINDS = ['provisioning', 'dns', 'payment', 'postal', 'collection', 'addon'] as const;
export type ProviderSettingsKind = (typeof PROVIDER_SETTINGS_KINDS)[number];

/** Implemented by providers that declare console settings. */
export interface ProviderWithSettings {
  readonly settings?: readonly ProviderSettingDefinition[];
}

/** Category prefix of add-on module settings (one category per module). */
export const ADDON_SETTINGS_CATEGORY_PREFIX = 'addons_';

/** Settings category of an add-on module: `addons_<module key>` (lower case, `[a-z0-9-]`, at most 64 characters). */
export function addonSettingsCategory(moduleKey: string): string {
  const key = moduleKey
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .slice(0, 64);

  return `${ADDON_SETTINGS_CATEGORY_PREFIX}${key || 'module'}`;
}
