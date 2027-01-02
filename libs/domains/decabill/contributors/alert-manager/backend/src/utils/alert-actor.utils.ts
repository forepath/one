import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException } from '@nestjs/common';

import type { AlertActor } from '../types/alert-access.types';

/** The customer who is signed in. */
export function customerActor(req?: RequestWithUser): AlertActor & { userId: string } {
  const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, actorUserId: userId };
}

/** An administrator or manager; everybody else is refused. */
export function adminActor(req?: RequestWithUser): AlertActor {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
