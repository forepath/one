import { UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import type { UserInfoFromRequest } from '../../utils/billing-access.utils';

/**
 * Publishing templates / building blocks is limited to admins (managers manage drafts). The static credential may;
 * personal access tokens of admins need the route's `documents:admin` scope (checked by the guard).
 */
export function ensureDocumentsFullAdmin(userInfo: UserInfoFromRequest): void {
  if (userInfo.isApiKeyAuth) {
    return;
  }

  if (userInfo.userRole !== UserRole.ADMIN) {
    throw new ForbiddenException('Only admins can publish');
  }
}
