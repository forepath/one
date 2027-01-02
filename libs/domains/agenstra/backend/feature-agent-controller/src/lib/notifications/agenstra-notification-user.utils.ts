import { getUserFromRequest, type RequestWithUser } from '@forepath/identity/backend';
import type { Request } from 'express';

/** The account of a request. The static credential has none. */
export function notificationUserIdOf(request: Request): string | undefined {
  const { isApiKeyAuth, userId } = getUserFromRequest(request as RequestWithUser);

  return isApiKeyAuth ? undefined : userId;
}
