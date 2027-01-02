import { parsePatScope } from '@forepath/shared/backend/util-access';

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

/** Reading what only administrators may see. These scopes stand for the administrator like an `:admin` scope. */
const ADMIN_READ_PAT_SCOPES: readonly string[] = ['queues:read'];

export function isAdminReadPatScope(scope: string): boolean {
  return ADMIN_READ_PAT_SCOPES.includes(scope);
}

/** `<resource>:admin` scopes are only grantable to (and only effective for) admin users. */
export function isAdminPatScope(scope: string): boolean {
  return isAdminReadPatScope(scope) || parsePatScope(scope)?.level === 'admin';
}
