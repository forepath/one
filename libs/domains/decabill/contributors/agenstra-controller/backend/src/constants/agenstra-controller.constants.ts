/** Stored with plans and services, so it never changes. */
export const AGENSTRA_CONTROLLER_STACK_KEY = 'agenstra-controller';
export const AGENSTRA_CONTROLLER_NAME = 'Agenstra Controller';

/** Settings of the product that the stack reads. The plan editor and the order form show only these. */
export const AGENSTRA_CONTROLLER_PRODUCT_CONFIG_FIELDS = [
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
