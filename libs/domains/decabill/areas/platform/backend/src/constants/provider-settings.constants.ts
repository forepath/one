export const SETTING_KEY_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;
export const SETTING_TYPES = new Set<string>([
  'string',
  'text',
  'secret',
  'boolean',
  'integer',
  'number',
  'enum',
  'url',
  'email',
  'cron',
  'timezone',
  'duration',
  'list',
  'color',
]);
/**
 * Keys a provider may never declare: infrastructure, cryptography, authentication, tenancy, code loading and process
 * variables only come from the environment.
 */
export const DENIED_SETTING_KEYS = new Set([
  'ENCRYPTION_KEY',
  'BILLING_FILE_SIGNING_SECRET',
  'STATIC_API_KEY',
  'API_KEY',
  'PORT',
  'HOST',
  'HOSTNAME',
  'NODE_ENV',
  'NODE_OPTIONS',
  'PATH',
  'HOME',
  'TZ',
]);
export const DENIED_SETTING_PREFIXES = [
  'DB_',
  'DATABASE_',
  'TYPEORM_',
  'DYNAMIC_',
  'TENANTS',
  'KEYCLOAK_',
  'JWT_',
  'CORS_',
  'AUTH_',
  'AUTHENTICATION_',
  'SESSION_',
  'VALKEY_',
  'REDIS_',
  'OPENSEARCH_',
  'FILE_STORAGE_',
  'S3_',
  'RATE_LIMIT',
  'THROTTLE',
  'NODE_',
  'NPM_',
  'LD_',
  'SETTINGS_OVERRIDES',
];
