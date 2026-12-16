/**
 * Provisioning service ids persisted in plan defaults and subscription item snapshots (`service`).
 *
 * Besides `custom` (admin script) and `none` (bare server) every value is the key of an integrated stack. Stacks are
 * self-contained contributors (first-party contributor modules and DYNAMIC_INTEGRATED_STACK_MODULES) registered in
 * IntegratedStackRegistryService: core code never lists them. The helpers here only check the key syntax and map
 * legacy aliases the stacks declare (`legacyKeys`); whether a stack exists is decided by the registry.
 */
export enum ProvisioningServiceType {
  Custom = 'custom',
  None = 'none',
}

/** Integrated stack key or one of the non-stack provisioning types. */
export type ProvisioningService = string;

/** Key syntax of an integrated stack (same as contributor source keys). */
export const INTEGRATED_STACK_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;

const RESERVED_SERVICE_IDS = new Set<string>([ProvisioningServiceType.Custom, ProvisioningServiceType.None]);
/** Legacy alias -> stack key, filled from the stacks' `legacyKeys` when they register. */
const legacyAliases = new Map<string, string>();
/** Stack implied by legacy plans and items that have no `service` (declared with `legacyDefault`). */
let legacyDefaultStackKey: string | null = null;

/**
 * Records the legacy aliases of a stack (and whether it is the legacy default). Called by
 * IntegratedStackRegistryService.register; aliases never shadow a registered key.
 */
export function registerIntegratedStackKeyAliases(
  key: string,
  options: { legacyKeys?: readonly string[]; legacyDefault?: boolean } = {},
): void {
  for (const alias of options.legacyKeys ?? []) {
    const trimmed = alias?.trim();

    if (trimmed && trimmed !== key && INTEGRATED_STACK_KEY_PATTERN.test(trimmed)) {
      legacyAliases.set(trimmed, key);
    }
  }

  if (options.legacyDefault) {
    legacyDefaultStackKey = key;
  }
}

/** Test helper: forgets every registered alias and the legacy default. */
export function resetIntegratedStackKeyAliases(): void {
  legacyAliases.clear();
  legacyDefaultStackKey = null;
}

/** Stack used for legacy data without a `service` (null when no stack declared `legacyDefault`). */
export function legacyDefaultIntegratedStackKey(): string | null {
  return legacyDefaultStackKey;
}

/** True when the value is syntactically an integrated stack key (not `custom` / `none`). */
export function isIntegratedStackKey(value: string | null | undefined): value is string {
  return typeof value === 'string' && INTEGRATED_STACK_KEY_PATTERN.test(value) && !RESERVED_SERVICE_IDS.has(value);
}

/**
 * Maps a stored or requested integrated service id to its stack key (legacy aliases resolved). Returns null for
 * `custom`, `none` and values that are no valid stack key. Does not check that the stack is registered.
 */
export function canonicalizeIntegratedProvisioningService(value: string | null | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (!trimmed) {
    return null;
  }

  const aliased = legacyAliases.get(trimmed) ?? trimmed;

  return isIntegratedStackKey(aliased) ? aliased : null;
}

/**
 * Maps a stored or requested service id (integrated, custom, none or legacy alias) for read paths. A missing value is
 * legacy data and means the legacy default stack. Invalid values return '' (no stack matches).
 */
export function canonicalizeProvisioningService(value: string | null | undefined): ProvisioningService {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (trimmed === ProvisioningServiceType.Custom) {
    return ProvisioningServiceType.Custom;
  }

  if (trimmed === ProvisioningServiceType.None) {
    return ProvisioningServiceType.None;
  }

  if (!trimmed) {
    return legacyDefaultStackKey ?? '';
  }

  return canonicalizeIntegratedProvisioningService(trimmed) ?? '';
}

export function noProvisioningOptionLabel(): string {
  return 'No provisioning';
}

export function noProvisioningOptionDescription(): string {
  return 'Bare server without a preinstalled software stack. Access it with the SSH key from the service page.';
}
