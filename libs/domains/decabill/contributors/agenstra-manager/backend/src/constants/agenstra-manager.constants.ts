/** Stored with plans and services, so it never changes. */
export const AGENSTRA_MANAGER_STACK_KEY = 'agenstra-manager';
export const AGENSTRA_MANAGER_NAME = 'Agenstra Manager';

/** Settings of the product that the stack reads. The plan editor and the order form show only these. */
export const AGENSTRA_MANAGER_PRODUCT_CONFIG_FIELDS = [
  'authenticationMethod',
  'staticApiKey',
  'smtp',
  'oidc',
  'git',
] as const;
