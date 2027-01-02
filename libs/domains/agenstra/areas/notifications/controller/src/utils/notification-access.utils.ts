import {
  assertPatScopes,
  getUserFromRequest,
  isAdministrativeRole,
  type RequestWithUser,
} from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

/** Only administrators and managers, and tokens with the permission, may change webhooks. */
export function assertNotificationAdmin(request: Request): void {
  const user = getUserFromRequest(request as RequestWithUser);

  if (!user.isApiKeyAuth && !isAdministrativeRole(user.userRole)) {
    throw new ForbiddenException('Admin only');
  }

  assertPatScopes(user, 'webhooks:admin');
}

/** The account of a request. The static credential has none. */
export function notificationUserIdOf(request: Request): string | undefined {
  const { isApiKeyAuth, userId } = getUserFromRequest(request as RequestWithUser);

  return isApiKeyAuth ? undefined : userId;
}
