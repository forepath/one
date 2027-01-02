import { PAT_SCOPE_LEVELS } from './constants/pat-scopes.constants';
import { ForbiddenException } from '@nestjs/common';

import type { UserRole } from './user-role.types';

/** Who sent a request, as far as the access rules need it. */
export interface UserInfoFromRequest {
  userId?: string;
  userRole?: UserRole;
  isApiKeyAuth: boolean;
  amr?: string[];
  scopes?: string[];
}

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

/**
 * When the caller authenticated via PAT, require all listed scopes (no-op for password/API-key).
 * Higher levels on the same resource satisfy lower ones (`admin` ⊇ `write` ⊇ `read`).
 */
export function assertPatScopes(userInfo: UserInfoFromRequest, ...requiredScopes: string[]): void {
  if (userInfo.isApiKeyAuth || !(userInfo.amr ?? []).includes('pat')) {
    return;
  }

  const missing = getMissingPatScopes(userInfo.scopes ?? [], requiredScopes);

  if (missing.length > 0) {
    throw new ForbiddenException(`Insufficient token scope. Missing: ${missing.join(', ')}`);
  }
}
