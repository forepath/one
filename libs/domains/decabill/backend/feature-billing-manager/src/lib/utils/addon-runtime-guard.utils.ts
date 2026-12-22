/**
 * Pure helpers of the generic add-on runtime guards (`BillingAddonModule.requiredModules`, `guards`, `readiness`).
 * Module keys are compared exactly (registry keys); helpers never touch the database.
 */

/** Lookup of the module keys a module requires (empty for unknown modules). */
export type RequiredModulesOf = (moduleKey: string) => readonly string[];

/** Module keys of declared required modules: trimmed, without blanks, duplicates and the module itself. */
export function normalizeRequiredModuleKeys(raw: unknown, ownKey?: string): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const keys: string[] = [];

  for (const entry of raw) {
    const value =
      entry && typeof entry === 'object' ? (entry as Record<string, unknown>)['moduleKey'] : (undefined as unknown);
    const key = typeof value === 'string' ? value.trim() : '';

    if (key && key !== ownKey && !keys.includes(key)) {
      keys.push(key);
    }
  }

  return keys;
}

/** Required modules of `moduleKey` missing from `activeModuleKeys`. */
export function findMissingRequiredModules(
  moduleKey: string,
  activeModuleKeys: Iterable<string>,
  requiredOf: RequiredModulesOf,
): string[] {
  const active = new Set(activeModuleKeys);

  return requiredOf(moduleKey).filter((key) => !active.has(key));
}

/**
 * Modules in `remainingModuleKeys` that require `moduleKey` (removal of `moduleKey` would leave them without it).
 * Empty when another remaining add-on still provides `moduleKey`.
 */
export function findDependentModules(
  moduleKey: string,
  remainingModuleKeys: Iterable<string>,
  requiredOf: RequiredModulesOf,
): string[] {
  const remaining = [...new Set(remainingModuleKeys)];

  if (remaining.includes(moduleKey)) {
    return [];
  }

  return remaining.filter((key) => key !== moduleKey && requiredOf(key).includes(moduleKey));
}

/**
 * Stable topological order: an entry whose module requires the module of another entry comes after it (required
 * first). Entries without a module key keep their relative position among the rest; cycles keep the given order.
 * Reverse the result for teardown (dependents first).
 */
export function sortByModuleDependencies<T>(
  entries: readonly T[],
  moduleKeyOf: (entry: T) => string | null | undefined,
  requiredOf: RequiredModulesOf,
): T[] {
  const keys = entries.map((entry) => moduleKeyOf(entry)?.trim() || null);
  const present = new Set(keys.filter((key): key is string => key !== null));
  const placed = new Set<number>();
  const placedKeys = new Map<string, number>();
  const result: T[] = [];
  const pendingCountOf = (key: string): number => {
    const all = keys.filter((candidate) => candidate === key).length;

    return all - (placedKeys.get(key) ?? 0);
  };
  const isBlocked = (index: number): boolean => {
    const key = keys[index];

    if (key === null) {
      return false;
    }

    return requiredOf(key).some(
      (required) => required !== key && present.has(required) && pendingCountOf(required) > 0,
    );
  };

  while (placed.size < entries.length) {
    let progressed = false;

    for (let index = 0; index < entries.length; index++) {
      if (placed.has(index) || isBlocked(index)) {
        continue;
      }

      placed.add(index);
      result.push(entries[index]);

      const key = keys[index];

      if (key !== null) {
        placedKeys.set(key, (placedKeys.get(key) ?? 0) + 1);
      }

      progressed = true;
      // Restart so a freshly unblocked dependent does not overtake an earlier independent entry.
      break;
    }

    if (!progressed) {
      // Cycle: place the remaining entries in their given order.
      for (let index = 0; index < entries.length; index++) {
        if (!placed.has(index)) {
          placed.add(index);
          result.push(entries[index]);
        }
      }
    }
  }

  return result;
}

/** Module key of a module catalog add-on (null for script add-ons and missing keys). */
export function moduleKeyOfAddon(
  addon: { implementationType?: string | null; moduleKey?: string | null } | null | undefined,
): string | null {
  return addon?.implementationType === 'module' && addon.moduleKey?.trim() ? addon.moduleKey.trim() : null;
}
