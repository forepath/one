/** Provider kinds with their own settings category (`addon`: one category per module, see {@link addonSettingsCategory}). */
export const PROVIDER_SETTINGS_KINDS = ['provisioning', 'dns', 'payment', 'postal', 'collection', 'addon'] as const;

/** Category prefix of add-on module settings (one category per module). */
export const ADDON_SETTINGS_CATEGORY_PREFIX = 'addons_';
