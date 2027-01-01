import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

import type { AlertActor } from '../services/alert-access.service';

export const uuidPipe = new ParseUUIDPipe({ version: '4' });

export function customerActor(req?: RequestWithUser): AlertActor & { userId: string } {
  const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, actorUserId: userId };
}

export function adminActor(req?: RequestWithUser): AlertActor {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
