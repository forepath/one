/** How a legacy variable name is carried over to its current name. */
export type LegacyEnvAliasMode = 'fallback' | 'merge-list';

export interface LegacyEnvAlias {
  legacyKey: string;
  key: string;
  /**
   * `fallback`: the legacy value applies only while the current name is unset.
   * `merge-list`: comma-separated lists (DYNAMIC_* plugin specs) are merged, duplicates dropped.
   */
  mode: LegacyEnvAliasMode;
}

/** Names from before "Cloud-Init configs" became "Scripts"; still read so existing deployments keep working. */
export const LEGACY_SCRIPT_ENV_ALIASES: readonly LegacyEnvAlias[] = [
  { legacyKey: 'BILLING_CLOUD_INIT_REMOTE_DELIVERY', key: 'BILLING_SCRIPT_REMOTE_DELIVERY', mode: 'fallback' },
  { legacyKey: 'BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES', key: 'BILLING_SCRIPT_PAYLOAD_TTL_MINUTES', mode: 'fallback' },
  {
    legacyKey: 'CLOUD_INIT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL',
    key: 'SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL',
    mode: 'fallback',
  },
  { legacyKey: 'DYNAMIC_CLOUD_INIT_MODULES', key: 'DYNAMIC_SCRIPT_MODULES', mode: 'merge-list' },
];

/**
 * Copies legacy environment variables to their current names (before settings overrides and plugins are loaded).
 * Returns the legacy keys that were applied, so the caller can log a deprecation notice.
 */
export function applyLegacyEnvAliases(
  env: NodeJS.ProcessEnv,
  aliases: readonly LegacyEnvAlias[] = LEGACY_SCRIPT_ENV_ALIASES,
): string[] {
  const applied: string[] = [];

  for (const { legacyKey, key, mode } of aliases) {
    const legacy = env[legacyKey]?.trim();

    if (!legacy) {
      continue;
    }

    const current = env[key]?.trim();

    if (mode === 'merge-list') {
      const merged = [...splitList(current), ...splitList(legacy)];
      const unique = merged.filter((entry, index) => merged.indexOf(entry) === index);

      env[key] = unique.join(',');
      applied.push(legacyKey);
    } else if (!current) {
      env[key] = legacy;
      applied.push(legacyKey);
    }
  }

  return applied;
}

function splitList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}
