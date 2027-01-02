/** Categories of the settings page, in this order. */
export const BILLING_SETTINGS_CATEGORIES = [
  'issuer',
  'documents',
  'tax',
  'withdrawal',
  'payments',
  'email',
  'postal',
  'dunning',
  'collection',
  'links',
  'datev',
  'accounting',
  'cost_centers',
  'fleet',
  'price_recalc',
  'provisioning',
  'providers_provisioning',
  'providers_dns',
  'providers_payment',
  'providers_postal',
  'providers_collection',
  'files',
  'background_jobs',
] as const;

export type BillingSettingsCategory = (typeof BILLING_SETTINGS_CATEGORIES)[number];
