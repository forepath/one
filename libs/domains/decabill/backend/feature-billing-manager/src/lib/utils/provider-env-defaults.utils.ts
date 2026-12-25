import { STRICT_PROVIDER_CREDENTIALS_KEY } from '../cloud-accounts/constants/customer-cloud.constants';
import { ProviderEnvDefaultField } from '../dto/provider-detail.dto';

export const HETZNER_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'HETZNER_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
];

export const DIGITALOCEAN_ENV_DEFAULT_FIELDS: ProviderEnvDefaultField[] = [
  { envKey: 'DIGITALOCEAN_API_TOKEN', label: 'API token', sensitive: true, type: 'string' },
];

const PROVIDER_ENV_FIELDS: Record<string, ProviderEnvDefaultField[]> = {
  hetzner: HETZNER_ENV_DEFAULT_FIELDS,
  'digital-ocean': DIGITALOCEAN_ENV_DEFAULT_FIELDS,
};

export interface ProvisioningCredentials {
  apiToken?: string;
  /**
   * Credentials of a customer cloud account: providers must use exactly these values and never fall back to the
   * platform account (env tokens). See {@link requireProviderApiToken}.
   */
  strict?: boolean;
  /** All credential values by env key (plugin providers with more than one credential field). */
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

  return PROVIDER_ENV_FIELDS[providerId] ?? [];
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

export function resolveProviderApiToken(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): string | undefined {
  if (providerId === 'hetzner') {
    return resolveProviderEnvValue('HETZNER_API_TOKEN', providerDefaults);
  }

  if (providerId === 'digital-ocean') {
    return resolveProviderEnvValue('DIGITALOCEAN_API_TOKEN', providerDefaults);
  }

  return undefined;
}

export function getProvisioningCredentials(
  providerId: string,
  providerDefaults?: Record<string, string> | null,
): ProvisioningCredentials {
  const apiToken = resolveProviderApiToken(providerId, providerDefaults);

  if (isStrictProviderDefaults(providerDefaults)) {
    if (!apiToken) {
      throw new CustomerCloudCredentialsMissingError(providerId);
    }

    const values = { ...(providerDefaults ?? {}) };

    delete values[STRICT_PROVIDER_CREDENTIALS_KEY];

    return { apiToken, strict: true, values };
  }

  return apiToken ? { apiToken } : {};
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
