import { STRICT_PROVIDER_CREDENTIALS_KEY } from '../cloud-accounts/constants/customer-cloud.constants';
import { ProviderEnvDefaultField } from '../dto/provider-detail.dto';

export const HETZNER_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'HETZNER_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
];

export const DIGITALOCEAN_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'DIGITALOCEAN_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
];

export const VULTR_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'VULTR_API_KEY', label: 'API key', sensitive: true, type: 'string' },
];

export const LINODE_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'LINODE_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
];

/**
 * Decabill-specific names: the generic `AWS_*` variables may already configure other clients of the process (S3 file
 * storage) and must never become provisioning credentials by accident.
 */
export const AWS_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'AWS_PROVISIONING_ACCESS_KEY_ID', label: 'Access key ID', sensitive: true, type: 'string', required: true },
  {
    envKey: 'AWS_PROVISIONING_SECRET_ACCESS_KEY',
    label: 'Secret access key',
    sensitive: true,
    type: 'string',
    required: true,
  },
];

export const AZURE_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'AZURE_PROVISIONING_TENANT_ID', label: 'Tenant ID', sensitive: false, type: 'string', required: true },
  { envKey: 'AZURE_PROVISIONING_CLIENT_ID', label: 'Client ID', sensitive: false, type: 'string', required: true },
  {
    envKey: 'AZURE_PROVISIONING_CLIENT_SECRET',
    label: 'Client secret',
    sensitive: true,
    type: 'string',
    required: true,
  },
  {
    envKey: 'AZURE_PROVISIONING_SUBSCRIPTION_ID',
    label: 'Subscription ID',
    sensitive: false,
    type: 'string',
    required: true,
  },
];

export const DATAFOREST_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'DATAFOREST_API_TOKEN', label: 'API token', sensitive: true, type: 'string', required: true },
  { envKey: 'DATAFOREST_PROJECT_ID', label: 'Project ID', sensitive: false, type: 'string', required: true },
];

export const OPENSRS_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'OPENSRS_USERNAME', label: 'Reseller username', sensitive: false, type: 'string', required: true },
  { envKey: 'OPENSRS_API_KEY', label: 'API key', sensitive: true, type: 'string', required: true },
];

export const DYNADOT_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'DYNADOT_API_KEY', label: 'API key', sensitive: true, type: 'string', required: true },
  { envKey: 'DYNADOT_API_SECRET', label: 'API secret', sensitive: true, type: 'string', required: true },
];

export const RESELLERINTERFACE_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'RESELLERINTERFACE_USERNAME', label: 'API username', sensitive: false, type: 'string', required: true },
  { envKey: 'RESELLERINTERFACE_PASSWORD', label: 'API password', sensitive: true, type: 'string', required: true },
];

/** Own names: the registrar needs other rights (and may be another account) than the DNS provider. */
export const CLOUDFLARE_REGISTRAR_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'CLOUDFLARE_REGISTRAR_API_TOKEN', label: 'API token', sensitive: true, type: 'string', required: true },
  { envKey: 'CLOUDFLARE_REGISTRAR_ACCOUNT_ID', label: 'Account ID', sensitive: false, type: 'string', required: true },
];

const BUILT_IN_PROVIDER_ENV_FIELDS: ReadonlyMap<string, ProviderEnvDefaultField[]> = new Map([
  ['hetzner', HETZNER_ENV_DEFAULT_FIELDS],
  ['digital-ocean', DIGITALOCEAN_ENV_DEFAULT_FIELDS],
  ['vultr', VULTR_ENV_DEFAULT_FIELDS],
  ['linode', LINODE_ENV_DEFAULT_FIELDS],
  ['aws', AWS_ENV_DEFAULT_FIELDS],
  ['azure', AZURE_ENV_DEFAULT_FIELDS],
  ['dataforest', DATAFOREST_ENV_DEFAULT_FIELDS],
  ['opensrs', OPENSRS_ENV_DEFAULT_FIELDS],
  ['dynadot', DYNADOT_ENV_DEFAULT_FIELDS],
  ['resellerinterface', RESELLERINTERFACE_ENV_DEFAULT_FIELDS],
  ['cloudflare-registrar', CLOUDFLARE_REGISTRAR_ENV_DEFAULT_FIELDS],
]);
/** Credential fields declared by plugin providers (filled by the provider registry). */
const pluginProviderEnvFields = new Map<string, ProviderEnvDefaultField[]>();

/** Makes the credential fields of a registered provider known; built-in providers keep their own definition. */
export function registerProviderEnvDefaultFields(
  providerId: string,
  fields: readonly ProviderEnvDefaultField[] | undefined,
): void {
  if (BUILT_IN_PROVIDER_ENV_FIELDS.has(providerId)) {
    return;
  }

  if (fields?.length) {
    pluginProviderEnvFields.set(providerId, [...fields]);
  } else {
    pluginProviderEnvFields.delete(providerId);
  }
}

export interface ProvisioningCredentials {
  /** Value of the provider's first credential field (the only one of single-token providers). */
  apiToken?: string;
  /**
   * Credentials of a customer cloud account: providers must use exactly these values and never fall back to the
   * platform account (env tokens). See {@link requireProviderApiToken}.
   */
  strict?: boolean;
  /** All credential values by env key, always from one source (see {@link resolveProviderCredentialValues}). */
  values?: Record<string, string>;
}

/** Thrown when strict (customer cloud) credentials lack the provider's token: never fall back to the platform. */
export class CustomerCloudCredentialsMissingError extends Error {
  constructor(providerId?: string) {
    super(`The customer cloud account has no credentials for provider ${providerId ?? 'unknown'}`);
    this.name = 'CustomerCloudCredentialsMissingError';
  }
}

const UNSAFE_CREDENTIAL_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Whether a provider defaults map was resolved from a customer cloud account (no env fallback). */
export function isStrictProviderDefaults(providerDefaults: Record<string, string> | null | undefined): boolean {
  return providerDefaults?.[STRICT_PROVIDER_CREDENTIALS_KEY] === 'true';
}

/** Provider defaults map of a customer cloud account: its credential values plus the strict marker. */
export function buildStrictProviderDefaults(
  credentials: Record<string, string> | null | undefined,
): Record<string, string> {
  const entries: Array<[string, string]> = [];

  for (const [key, value] of Object.entries(credentials ?? {})) {
    // Stored keys never reach an object's prototype: unsafe keys are dropped and the map is built from entries
    // (defined, never assigned through a setter).
    if (UNSAFE_CREDENTIAL_KEYS.has(key) || key === STRICT_PROVIDER_CREDENTIALS_KEY) {
      continue;
    }

    if (typeof value === 'string' && value.trim()) {
      entries.push([key, value.trim()]);
    }
  }

  entries.push([STRICT_PROVIDER_CREDENTIALS_KEY, 'true']);

  return Object.fromEntries(entries);
}

/**
 * The API token a provider module must use for a call: the given token, or (only for platform credentials) none so
 * the module falls back to its env token. Strict credentials without a token throw instead of falling back.
 */
export function requireProviderApiToken(credentials: ProvisioningCredentials | undefined): string | undefined {
  const token = credentials?.apiToken?.trim();

  if (credentials?.strict && !token) {
    throw new CustomerCloudCredentialsMissingError();
  }

  return token || undefined;
}

export function getProviderEnvDefaultFields(providerId: string | null | undefined): ProviderEnvDefaultField[] {
  if (!providerId?.trim()) {
    return [];
  }

  return BUILT_IN_PROVIDER_ENV_FIELDS.get(providerId) ?? pluginProviderEnvFields.get(providerId) ?? [];
}

/**
 * Union of env default fields across one or more providers (deduped by envKey, order preserved).
 */
export function getProvidersEnvDefaultFields(providerIds: Array<string | null | undefined>): ProviderEnvDefaultField[] {
  const seen = new Set<string>();
  const out: ProviderEnvDefaultField[] = [];

  for (const providerId of providerIds) {
    for (const field of getProviderEnvDefaultFields(providerId)) {
      if (seen.has(field.envKey)) {
        continue;
      }

      seen.add(field.envKey);
      out.push(field);
    }
  }

  return out;
}

export function getProviderEnvDefaultFieldKeys(providerId: string | null | undefined): string[] {
  return getProviderEnvDefaultFields(providerId).map((field) => field.envKey);
}

export function getProvidersEnvDefaultFieldKeys(providerIds: Array<string | null | undefined>): string[] {
  return getProvidersEnvDefaultFields(providerIds).map((field) => field.envKey);
}

export function sanitizeProviderDefaults(
  input: Record<string, string> | undefined | null,
  allowedKeys: string[],
): Record<string, string> {
  if (!input) {
    return {};
  }

  const allowed = new Set(allowedKeys);
  const result: Record<string, string> = {};

  for (const [key, value] of Object.entries(input)) {
    if (!allowed.has(key)) {
      continue;
    }

    const trimmed = typeof value === 'string' ? value.trim() : '';

    if (trimmed) {
      result[key] = trimmed;
    }
  }

  return result;
}

export function resolveProviderEnvValue(
  envKey: string,
  providerDefaults: Record<string, string> | null | undefined,
): string | undefined {
  const override = providerDefaults?.[envKey]?.trim();

  if (override) {
    return override;
  }

  // Customer cloud credentials: never the platform account's env token.
  if (isStrictProviderDefaults(providerDefaults)) {
    return undefined;
  }

  const envValue = process.env[envKey]?.trim();

  return envValue || undefined;
}

/**
 * Credential values of a provider by env key. A credential set is never mixed from two sources: as soon as the
 * overriding map (service type or customer cloud account) carries one of the provider's fields, only its values count
 * and missing ones stay missing instead of being completed from the platform's environment.
 */
export function resolveProviderCredentialValues(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): Record<string, string> {
  const fields = getProviderEnvDefaultFields(providerId);
  const useOverride =
    isStrictProviderDefaults(providerDefaults) || fields.some((field) => providerDefaults?.[field.envKey]?.trim());
  const entries: Array<[string, string]> = [];

  for (const field of fields) {
    const value = (useOverride ? providerDefaults?.[field.envKey] : process.env[field.envKey])?.trim();

    if (value) {
      entries.push([field.envKey, value]);
    }
  }

  return Object.fromEntries(entries);
}

/**
 * Whether a complete credential set is available for the provider (service type, platform settings / environment or
 * customer cloud account). Providers that declare no credential fields need none.
 */
export function hasCompleteProviderCredentials(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): boolean {
  return hasCompleteCredentialValues(providerId, resolveProviderCredentialValues(providerId, providerDefaults));
}

export function hasCompleteCredentialValues(providerId: string, values: Record<string, string>): boolean {
  // Plugins that say nothing about their fields only ever needed the first one.
  return getProviderEnvDefaultFields(providerId).every(
    (field, index) => !(field.required ?? index === 0) || Boolean(values[field.envKey]?.trim()),
  );
}

export function resolveProviderApiToken(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): string | undefined {
  const [firstField] = getProviderEnvDefaultFields(providerId);

  return firstField ? resolveProviderCredentialValues(providerId, providerDefaults)[firstField.envKey] : undefined;
}

export function getProvisioningCredentials(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): ProvisioningCredentials {
  const apiToken = resolveProviderApiToken(providerId, providerDefaults);

  if (isStrictProviderDefaults(providerDefaults)) {
    if (!apiToken || !hasCompleteProviderCredentials(providerId, providerDefaults)) {
      throw new CustomerCloudCredentialsMissingError(providerId);
    }

    const values = { ...(providerDefaults ?? {}) };

    delete values[STRICT_PROVIDER_CREDENTIALS_KEY];

    return { apiToken, strict: true, values };
  }

  const values = resolveProviderCredentialValues(providerId, providerDefaults);

  // An incomplete set is passed on as it is: dropping it would silently switch to the platform's account.
  return Object.keys(values).length > 0 ? { ...(apiToken ? { apiToken } : {}), values } : {};
}

/**
 * Credential values a multi-field provider module must use for a call. Without passed values the platform's
 * environment is used; strict credentials never fall back to it.
 */
export function requireProviderCredentialValues(
  providerId: string,
  credentials: ProvisioningCredentials | undefined,
): Record<string, string> {
  if (credentials?.values) {
    return credentials.values;
  }

  if (credentials?.strict) {
    throw new CustomerCloudCredentialsMissingError(providerId);
  }

  return resolveProviderCredentialValues(providerId);
}

export function maskProviderDefaultsForResponse(
  providerDefaults: Record<string, string> | null | undefined,
  fields: ProviderEnvDefaultField[],
): { providerDefaultsConfigured: Record<string, boolean> } {
  const providerDefaultsConfigured: Record<string, boolean> = {};

  for (const field of fields) {
    providerDefaultsConfigured[field.envKey] = Boolean(providerDefaults?.[field.envKey]?.trim());
  }

  return { providerDefaultsConfigured };
}

export function normalizeStoredProviderDefaults(
  providerDefaults: Record<string, string> | null | undefined,
): Record<string, string> {
  return providerDefaults ?? {};
}
