/**
 * Shared PAT scopes for identity surfaces used by all products.
 * Product catalogs union these in (same idea as IDENTITY_EMAIL_EVENTS).
 */
export const IDENTITY_PAT_SCOPES = [
  'users:admin',
  'webhooks:admin',
  'updates:admin',
  'queues:read',
  'queues:admin',
  'mcp:write',
] as const;

/**
 * Lets a personal access token open the MCP endpoint. It grants nothing else: what the token can do there is decided by
 * its other scopes. Never assigned implicitly (consoles leave it out of "all scopes") and not available to apps.
 */
export const MCP_ACCESS_SCOPE = 'mcp:write' satisfies (typeof IDENTITY_PAT_SCOPES)[number];

/** Scopes only personal access tokens may carry (apps can neither request nor be granted them). */
export const PAT_ONLY_SCOPES: readonly string[] = [MCP_ACCESS_SCOPE];

export type IdentityPatScope = (typeof IDENTITY_PAT_SCOPES)[number];

/**
 * PAT scope access levels, lowest → highest. Scopes follow `<resource>:<level>`, where the resource may carry one
 * namespace segment (`<namespace>:<name>`, e.g. `websocket:clients:read`):
 *
 * - `read`  — read operations in non-admin scope
 * - `write` — all other non-admin operations (implies `read`)
 * - `admin` — operations reserved to admins and their UI / API (implies `write` and `read`)
 */
export const PAT_SCOPE_LEVELS = ['read', 'write', 'admin'] as const;

export type PatScopeLevel = (typeof PAT_SCOPE_LEVELS)[number];

const PAT_SCOPE_PATTERN = /^([a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)?):(read|write|admin)$/;

/** Split `<resource>:<level>` (resource optionally namespaced); `undefined` when the scope does not follow the pattern. */
export function parsePatScope(scope: string): { resource: string; level: PatScopeLevel } | undefined {
  const match = PAT_SCOPE_PATTERN.exec(scope);

  if (!match) {
    return undefined;
  }

  return { resource: match[1], level: match[2] as PatScopeLevel };
}

/** Reading what only administrators may see. These scopes stand for the administrator like an `:admin` scope. */
const ADMIN_READ_PAT_SCOPES: readonly string[] = ['queues:read'];

export function isAdminReadPatScope(scope: string): boolean {
  return ADMIN_READ_PAT_SCOPES.includes(scope);
}

/** `<resource>:admin` scopes are only grantable to (and only effective for) admin users. */
export function isAdminPatScope(scope: string): boolean {
  return isAdminReadPatScope(scope) || parsePatScope(scope)?.level === 'admin';
}

/**
 * Whether a granted scope set satisfies one required scope.
 * A higher level on the same resource satisfies a lower one (`admin` ⊇ `write` ⊇ `read`).
 * Scopes that do not follow the pattern only match exactly (fail-closed).
 */
export function patScopeSatisfied(grantedScopes: Iterable<string>, requiredScope: string): boolean {
  const granted = grantedScopes instanceof Set ? (grantedScopes as Set<string>) : new Set(grantedScopes);

  if (granted.has(requiredScope)) {
    return true;
  }

  const required = parsePatScope(requiredScope);

  if (!required) {
    return false;
  }

  const requiredRank = PAT_SCOPE_LEVELS.indexOf(required.level);

  return PAT_SCOPE_LEVELS.slice(requiredRank + 1).some((level) => granted.has(`${required.resource}:${level}`));
}

/** Required scopes not satisfied by the granted set (all required scopes must be satisfied). */
export function getMissingPatScopes(grantedScopes: Iterable<string>, requiredScopes: readonly string[]): string[] {
  const granted = new Set(grantedScopes);

  return requiredScopes.filter((scope) => !patScopeSatisfied(granted, scope));
}
