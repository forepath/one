import {
  assertPatScopes,
  isAdministrativeRole,
  resolveUserRoleFromRoles,
  UserRole,
} from '@forepath/identity/backend/util-auth';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Request } from 'express';

import { ACCOUNT_SECURITY_SCOPE, INTERNAL_COST_SCOPE } from './constants/billing-scopes.constants';

export interface RequestWithUser extends Request {
  user?: {
    id: string;
    email?: string;
    roles?: string[];
    username?: string;
    amr?: string[];
    scopes?: string[];
    /** Session id of interactive sign-ins. */
    sid?: string;
  };
  apiKeyAuthenticated?: boolean;
}

export interface UserInfoFromRequest {
  userId?: string;
  userRole?: UserRole;
  isApiKeyAuth: boolean;
  amr?: string[];
  scopes?: string[];
}

export function getUserFromRequest(req: RequestWithUser): UserInfoFromRequest {
  const isApiKeyAuth = !!req.apiKeyAuthenticated;

  if (isApiKeyAuth) {
    return { isApiKeyAuth: true };
  }

  const user = req.user;

  if (!user?.id) {
    return { isApiKeyAuth: false };
  }

  const userRole: UserRole = resolveUserRoleFromRoles(user.roles);

  return {
    userId: user.id,
    userRole,
    isApiKeyAuth: false,
    amr: user.amr,
    scopes: user.scopes,
  };
}

export function getAuthenticatedUserFromRequest(req: RequestWithUser): UserInfoFromRequest & { userId: string } {
  const userInfo = getUserFromRequest(req);
  const userId = userInfo.userId;

  if (!userId) {
    throw new BadRequestException('User not authenticated');
  }

  return { ...userInfo, userId };
}

/** Administration access: admins and managers (or the static credential). */
export function ensureAdmin(userInfo: UserInfoFromRequest): void {
  if (userInfo.isApiKeyAuth) {
    return;
  }

  if (!isAdministrativeRole(userInfo.userRole)) {
    throw new ForbiddenException('Admin access required');
  }
}

/**
 * Gate the "acting on someone else's record" branch of owner-or-admin routes.
 * Requires the admin or manager role and, for personal access tokens, the resource's `:admin` scope
 * (the route-level scope only covers the caller's own records).
 */
export function ensureAdminForForeignRecord(userInfo: UserInfoFromRequest, adminScope: string): void {
  ensureAdmin(userInfo);
  assertPatScopes(userInfo, adminScope);
}

/**
 * Whether the caller may see internal employee costs (HR data, like employee profiles): admins only (managers never),
 * personal access tokens additionally need `employee_profile:admin`. The static credential may.
 */
export function canSeeInternalCosts(userInfo: UserInfoFromRequest): boolean {
  if (userInfo.isApiKeyAuth) {
    return true;
  }

  if (userInfo.userRole !== UserRole.ADMIN) {
    return false;
  }

  try {
    assertPatScopes(userInfo, INTERNAL_COST_SCOPE);

    return true;
  } catch {
    return false;
  }
}

/**
 * Whether the caller may see the security state of the account behind a profile (2FA, sessions, failed sign-ins):
 * console sessions and the static credential always (role checked by the route), personal access tokens only with
 * `users:admin`, like the identity user API.
 */
export function canSeeAccountSecurity(userInfo: UserInfoFromRequest): boolean {
  if (userInfo.isApiKeyAuth) {
    return true;
  }

  try {
    assertPatScopes(userInfo, ACCOUNT_SECURITY_SCOPE);

    return true;
  } catch {
    return false;
  }
}
