/** Permission for the settings page. */
export const SETTINGS_ADMIN_SCOPE = 'settings:admin';

export const SETTING_UPDATED_EVENT = 'setting.updated';
export const SETTING_DELETED_EVENT = 'setting.deleted';

/** Permission for the overview of what is switched on. */
export const BILLING_ADMIN_SCOPE = 'billing:admin';

/** Setting with the language of documents and emails for people who have not chosen one. */
export const BILLING_DEFAULT_LANGUAGE_KEY = 'BILLING_DEFAULT_LANGUAGE';

export const PLATFORM_SCOPES = [
  // What is switched on, overviews, statistics, billing at once; reading exchange rates
  BILLING_ADMIN_SCOPE,
  // Settings of a tenant and of all tenants. Only for administrators, also in the console
  SETTINGS_ADMIN_SCOPE,
] as const;
