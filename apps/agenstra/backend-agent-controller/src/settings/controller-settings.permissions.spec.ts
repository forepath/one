import { UserRole } from '@forepath/identity/backend';
import { INSTANCE_SCOPE_KEY } from '@forepath/notification-delivery-api';
import type { LiveViewer } from '@forepath/shared/backend/util-live';
import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

import { ControllerSettingsPermissions } from './controller-settings.permissions';

describe('ControllerSettingsPermissions', () => {
  const permissions = new ControllerSettingsPermissions();
  const requestOf = (role: UserRole) => ({ user: { id: `${role}-1`, roles: [role] } }) as unknown as Request;

  it('lets administrators and the static credential in', () => {
    expect(permissions.userIdOf(requestOf(UserRole.ADMIN))).toBe('admin-1');
    expect(permissions.userIdOf({ apiKeyAuthenticated: true } as unknown as Request)).toBeNull();
  });

  it.each([UserRole.MANAGER, UserRole.USER])('keeps the role %s out', (role) => {
    expect(() => permissions.userIdOf(requestOf(role))).toThrow(ForbiddenException);
    expect(permissions.canWatch({ roles: [role] } as unknown as LiveViewer)).toBe(false);
  });

  it('only knows the whole installation', () => {
    expect(permissions.resolveTarget()).toEqual({ level: 'global', tenantId: undefined });
    expect(permissions.describeViewer()).toEqual({ homeTenantId: null, canManageGlobal: true, viewableTenants: [] });
    expect(permissions.liveScopesOf()).toEqual([INSTANCE_SCOPE_KEY]);
    expect(permissions.canWatch({ roles: [UserRole.ADMIN] } as unknown as LiveViewer)).toBe(true);
  });
});
