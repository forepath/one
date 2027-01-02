import { getUserFromRequest, type RequestWithUser, UserRole } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import type { SettingsPermissions, SettingsTarget } from '@forepath/settings';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** Without tenants, there is one value for the whole installation. Managers may not change it on purpose. */
@Injectable()
export class ControllerSettingsPermissions implements SettingsPermissions {
  userIdOf(request: Request): string | null {
    const user = getUserFromRequest(request as RequestWithUser);

    if (user.isApiKeyAuth) return null;

    if (user.userRole !== UserRole.ADMIN) throw new ForbiddenException('Admin only');

    return user.userId ?? null;
  }

  describeViewer(): ReturnType<SettingsPermissions['describeViewer']> {
    return { homeTenantId: null, canManageGlobal: true, viewableTenants: [] };
  }

  resolveTarget(): SettingsTarget {
    return { level: 'global', tenantId: undefined };
  }

  canWatch({ roles }: LiveViewer): boolean {
    return roles.includes(UserRole.ADMIN);
  }

  liveScopesOf(): readonly string[] {
    return [INSTANCE_SCOPE_KEY];
  }
}
