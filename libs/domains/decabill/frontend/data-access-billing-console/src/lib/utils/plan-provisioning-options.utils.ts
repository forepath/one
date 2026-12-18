import type { PlanProvisioningOption } from '../types/billing.types';

/** Key syntax of an integrated stack (same as the backend). */
export const INTEGRATED_STACK_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

/** Option key (and persisted service id) for a bare server without a provisioning process. */
export const NO_PROVISIONING_OPTION_KEY = 'none';

/**
 * Stack of legacy plans without provisioning options and without a service (the backend's legacy default stack).
 * Legacy data only; the stacks themselves come from the integrated scripts (`GET /scripts`).
 */
export const LEGACY_DEFAULT_INTEGRATED_STACK_KEY = 'agenstra-controller';

/**
 * Integrated stack key of a stored or requested service id: any syntactically valid stack key (first-party or externally
 * loaded), not `custom` / `none`. Whether the stack exists is decided by the server.
 */
export function canonicalizeIntegratedProvisioningService(value: string | null | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (!trimmed || trimmed === 'custom' || trimmed === NO_PROVISIONING_OPTION_KEY) {
    return null;
  }

  return INTEGRATED_STACK_KEY_PATTERN.test(trimmed) ? trimmed : null;
}

export function encodeProvisioningOptionKey(option: PlanProvisioningOption): string {
  if (option.type === 'none') {
    return NO_PROVISIONING_OPTION_KEY;
  }

  if (option.type === 'integrated') {
    return `integrated:${option.service}`;
  }

  return `custom:${option.scriptId}`;
}

export function parseProvisioningOptionKey(key: string): PlanProvisioningOption | null {
  const trimmed = key?.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed === NO_PROVISIONING_OPTION_KEY) {
    return { type: 'none' };
  }

  if (trimmed.startsWith('integrated:')) {
    const service = canonicalizeIntegratedProvisioningService(trimmed.slice('integrated:'.length));

    return service ? { type: 'integrated', service } : null;
  }

  if (trimmed.startsWith('custom:')) {
    const scriptId = trimmed.slice('custom:'.length).trim();

    return scriptId ? { type: 'custom', scriptId } : null;
  }

  return null;
}

/**
 * Option key of a stored order config (offer line, cart line): the explicit `provisioningOptionKey` when present,
 * else derived from the persisted `service` / `scriptId` snapshot the server stores. Empty when unknown.
 */
export function provisioningOptionKeyFromConfig(config: Record<string, unknown> | null | undefined): string {
  const explicit = config?.['provisioningOptionKey'];

  if (typeof explicit === 'string' && explicit.trim()) {
    return explicit.trim();
  }

  const service = typeof config?.['service'] === 'string' ? config['service'].trim() : '';

  if (!service) {
    return '';
  }

  if (service === NO_PROVISIONING_OPTION_KEY) {
    return NO_PROVISIONING_OPTION_KEY;
  }

  if (service === 'custom') {
    const configId = config?.['scriptId'];

    return typeof configId === 'string' && configId.trim() ? `custom:${configId.trim()}` : '';
  }

  const integrated = canonicalizeIntegratedProvisioningService(service);

  return integrated ? `integrated:${integrated}` : '';
}

function parseProvisioningOptionEntry(value: unknown): PlanProvisioningOption | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const entry = value as Record<string, unknown>;

  if (entry['type'] === 'none') {
    return { type: 'none' };
  }

  if (entry['type'] === 'integrated' && typeof entry['service'] === 'string') {
    const service = canonicalizeIntegratedProvisioningService(entry['service']);

    if (service) {
      return { type: 'integrated', service };
    }
  }

  if (entry['type'] === 'custom' && typeof entry['scriptId'] === 'string' && entry['scriptId'].trim()) {
    return { type: 'custom', scriptId: entry['scriptId'].trim() };
  }

  return null;
}

export function parsePlanProvisioningOptions(
  providerConfigDefaults: Record<string, unknown> | undefined,
): PlanProvisioningOption[] {
  if (!providerConfigDefaults) {
    return [];
  }

  const rawOptions = providerConfigDefaults['provisioningOptions'];

  if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const result: PlanProvisioningOption[] = [];

  for (const entry of rawOptions) {
    const parsed = parseProvisioningOptionEntry(entry);

    if (!parsed) {
      continue;
    }

    const key = encodeProvisioningOptionKey(parsed);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(parsed);
  }

  return result;
}

function collectLegacyCustomProvisioningOptionKeys(providerConfigDefaults: Record<string, unknown>): string[] {
  const keys: string[] = [];
  const legacyIds = providerConfigDefaults['scriptIds'];

  if (Array.isArray(legacyIds)) {
    for (const id of legacyIds) {
      if (typeof id === 'string' && id.trim()) {
        keys.push(encodeProvisioningOptionKey({ type: 'custom', scriptId: id.trim() }));
      }
    }
  }

  if (providerConfigDefaults['service'] === 'custom') {
    const scriptId = providerConfigDefaults['scriptId'];

    if (typeof scriptId === 'string' && scriptId.trim()) {
      keys.push(encodeProvisioningOptionKey({ type: 'custom', scriptId: scriptId.trim() }));
    }
  }

  return [...new Set(keys)];
}

function inferLegacyPlanProvisioningOptionKeys(providerConfigDefaults: Record<string, unknown> | undefined): string[] {
  if (!providerConfigDefaults) {
    return [];
  }

  const legacyService = providerConfigDefaults['service'];

  if (legacyService === NO_PROVISIONING_OPTION_KEY) {
    return [NO_PROVISIONING_OPTION_KEY];
  }

  if (typeof legacyService === 'string') {
    const integrated = canonicalizeIntegratedProvisioningService(legacyService);

    if (integrated) {
      return [encodeProvisioningOptionKey({ type: 'integrated', service: integrated })];
    }
  }

  const customKeys = collectLegacyCustomProvisioningOptionKeys(providerConfigDefaults);

  if (customKeys.length > 0) {
    return customKeys;
  }

  if (legacyService === 'custom') {
    return [];
  }

  return [encodeProvisioningOptionKey({ type: 'integrated', service: LEGACY_DEFAULT_INTEGRATED_STACK_KEY })];
}

export function resolvePlanProvisioningOptionKeys(
  providerConfigDefaults: Record<string, unknown> | undefined,
): string[] {
  const explicit = parsePlanProvisioningOptions(providerConfigDefaults).map((option) =>
    encodeProvisioningOptionKey(option),
  );

  if (explicit.length > 0) {
    return explicit;
  }

  return inferLegacyPlanProvisioningOptionKeys(providerConfigDefaults);
}

export function planProvisioningOptionKeysFromDefaults(
  providerConfigDefaults: Record<string, unknown> | undefined,
): string[] {
  return resolvePlanProvisioningOptionKeys(providerConfigDefaults);
}

export function buildProvisioningOptionsFromKeys(keys: Iterable<string>): PlanProvisioningOption[] {
  const options: PlanProvisioningOption[] = [];

  for (const key of keys) {
    const parsed = parseProvisioningOptionKey(key);

    if (parsed) {
      options.push(parsed);
    }
  }

  return options;
}
