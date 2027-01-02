import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException } from '@nestjs/common';

import type { BackupActor } from '../types/backup-access.types';

export function customerActor(req?: RequestWithUser): BackupActor & { userId: string } {
  const { userId } = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userId) throw new BadRequestException('User not authenticated');

  return { userId, actorUserId: userId };
}

export function adminActor(req?: RequestWithUser): BackupActor {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}
