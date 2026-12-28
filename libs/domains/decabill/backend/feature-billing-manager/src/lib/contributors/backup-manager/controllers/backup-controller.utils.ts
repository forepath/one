import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '../../../utils/billing-access.utils';
import type { BackupActor } from '../services/backup-access.service';

export const uuidPipe = new ParseUUIDPipe({ version: '4' });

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
