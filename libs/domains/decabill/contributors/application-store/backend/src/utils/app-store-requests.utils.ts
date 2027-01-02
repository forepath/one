import { ensureAdmin, getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { BadRequestException } from '@nestjs/common';

import { APP_NAME_PIPE_PATTERN, VERSION_PIPE_PATTERN } from '../constants/application-store.constants';
import type { AppStoreActor } from '../types/app-store-access.types';

export function customerActor(req?: RequestWithUser): AppStoreActor & { userId: string } {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  if (!userInfo.userId) throw new BadRequestException('User not authenticated');

  return { userId: userInfo.userId, actorUserId: userInfo.userId };
}

export function adminActor(req?: RequestWithUser): AppStoreActor {
  const userInfo = getUserFromRequest(req ?? ({} as RequestWithUser));

  ensureAdmin(userInfo);

  return { asAdmin: true, ...(userInfo.userId ? { actorUserId: userInfo.userId } : {}) };
}

export function assertAppName(app: string): string {
  if (!APP_NAME_PIPE_PATTERN.test(app)) throw new BadRequestException('Invalid application name');

  return app;
}

export function assertVersion(version: string): string {
  if (!VERSION_PIPE_PATTERN.test(version)) throw new BadRequestException('Invalid version');

  return version;
}

export function assertUuid(value: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new BadRequestException('Invalid id');
  }

  return value;
}

export function templateQuery(
  repositoryId?: string,
  app?: string,
  version?: string,
): { repositoryId: string; app: string; version: string } | undefined {
  return repositoryId && app && version
    ? { repositoryId: assertUuid(repositoryId), app: assertAppName(app), version: assertVersion(version) }
    : undefined;
}
