import type { UserInfoFromRequest } from '@forepath/decabill/backend/util-billing-access';
import { UserRole } from '@forepath/shared/backend/util-access';
import { ForbiddenException } from '@nestjs/common';

/** Managers only work on drafts. The static credential may publish, personal access tokens need the permission of the route. */
export function assertCanPublish(userInfo: UserInfoFromRequest): void {
  if (userInfo.isApiKeyAuth) {
    return;
  }

  if (userInfo.userRole !== UserRole.ADMIN) {
    throw new ForbiddenException('Only admins can publish');
  }
}
