import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException } from '@nestjs/common';

import type { InterconnectAccessOptions } from '../types/interconnect-access.types';

export function customerActor(req?: RequestWithUser): InterconnectAccessOptions {
  const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, actorUserId: userId };
}

export function adminActor(req?: RequestWithUser): InterconnectAccessOptions {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
