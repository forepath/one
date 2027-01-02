const SCOPE_PREFIX = /^[a-z][a-z0-9_-]{0,63}$/;

/**
 * Permissions for access tokens: `defineScopes('antivirus', ['read', 'write'])` gives `antivirus:read`, `antivirus:write`.
 * Unlike keys, the prefix may contain underscores: tokens that customers already use name `system_updates:read`.
 */
export function defineScopes<const Prefix extends string, const Action extends string>(
  prefix: Prefix,
  actions: readonly Action[],
): readonly `${Prefix}:${Action}`[] {
  if (!SCOPE_PREFIX.test(prefix)) {
    throw new Error(
      `"${prefix}" is not a valid permission: use small letters, digits, hyphens and underscores, at most 64 characters`,
    );
  }

  return Object.freeze([...new Set(actions)].map((action): `${Prefix}:${Action}` => `${prefix}:${action}`));
}

/** The part before the colon. Every prefix belongs to exactly one area or contributor. */
export function scopePrefix(scope: string): string {
  return scope.split(':', 1)[0];
}
