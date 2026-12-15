import type { ValueTransformer } from 'typeorm';

/** Config keys from before "Cloud-Init configs" became "Scripts", mapped to their current names. */
const LEGACY_SCRIPT_KEYS: ReadonlyArray<readonly [legacy: string, current: string]> = [
  ['cloudInitConfigId', 'scriptId'],
  ['cloudInitConfigIds', 'scriptIds'],
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/**
 * Renames legacy script keys (`cloudInitConfigId` → `scriptId`, `cloudInitConfigIds` → `scriptIds`) anywhere in a
 * stored config (nested provisioning options included). A current key wins over a legacy one. Returns the input when
 * nothing had to change.
 */
export function upgradeLegacyScriptKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((entry) => {
      const upgraded = upgradeLegacyScriptKeys(entry);

      changed ||= upgraded !== entry;

      return upgraded;
    });

    return (changed ? next : value) as T;
  }

  if (!isPlainObject(value)) {
    return value;
  }

  let changed = false;
  const next: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(value)) {
    const upgraded = upgradeLegacyScriptKeys(entry);

    changed ||= upgraded !== entry;
    next[key] = upgraded;
  }

  for (const [legacy, current] of LEGACY_SCRIPT_KEYS) {
    if (legacy in next) {
      if (!(current in next)) {
        next[current] = next[legacy];
      }

      delete next[legacy];
      changed = true;
    }
  }

  return (changed ? next : value) as T;
}

/**
 * Wraps a column transformer of a stored config (encrypted JSON, so not migratable in SQL): values read from the
 * database get their legacy script keys upgraded; the next write stores the current keys.
 */
export function withLegacyScriptKeys(transformer: ValueTransformer): ValueTransformer {
  return {
    to: (value: unknown) => transformer.to(value),
    from: (value: unknown) => upgradeLegacyScriptKeys(transformer.from(value)),
  };
}
