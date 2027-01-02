/** Stored with plans and services, so it never changes. */
export const DECABILL_BILLING_STACK_KEY = 'decabill-billing';
export const DECABILL_BILLING_NAME = 'Decabill Billing';

/** Settings of the product that the stack reads. The plan editor and the order form show only these. */
export const DECABILL_BILLING_PRODUCT_CONFIG_FIELDS = [
  'authenticationMethod',
  'staticApiKey',
  'smtp',
  'oidc',
  'saml',
  'disableSignup',
  'disableForceLogin2fa',
  'hetznerApiToken',
  'digitaloceanApiToken',
] as const;

export const DECABILL_BILLING_STACK_DIR = '/opt/decabill-billing';
