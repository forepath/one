import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

import type { SwarmActor } from '../services/container-swarm-events.service';

export const uuidPipe = new ParseUUIDPipe({ version: '4' });

export function customerActor(req?: RequestWithUser): SwarmActor & { userId: string } {
  const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, actorUserId: userId };
}

export function adminActor(req?: RequestWithUser): SwarmActor {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}

/** How servers leave a swarm, from the query. */
export function leaveOptions(
  force?: string,
  confirm?: string,
  formerManager?: string,
): { force: boolean; confirm?: string; formerManager: boolean } {
  return { force: force === 'true', confirm, formerManager: formerManager === 'true' };
}
