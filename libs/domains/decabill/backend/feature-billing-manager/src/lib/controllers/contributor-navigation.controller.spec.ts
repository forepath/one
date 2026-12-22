import { REQUIRE_SCOPES_KEY, UserRole, USERS_ROLES_KEY } from '@forepath/identity/backend';
import { BadRequestException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';

import { ContributorNavigationController } from './contributor-navigation.controller';

describe('ContributorNavigationController', () => {
  const addonNavigation = { resolveForUser: jest.fn() };
  const controller = new ContributorNavigationController(addonNavigation as never);

  beforeEach(() => {
    jest.clearAllMocks();
    addonNavigation.resolveForUser.mockResolvedValue({ customer: [], admin: [] });
  });

  it('is a host route under contributor/navigation readable with subscriptions:read and open to every role', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ContributorNavigationController)).toBe('contributor/navigation');
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, ContributorNavigationController.prototype.list)).toEqual([
      'subscriptions:read',
    ]);
    expect(Reflect.getMetadata(USERS_ROLES_KEY, ContributorNavigationController.prototype.list)).toBeUndefined();
    expect(Reflect.getMetadata(USERS_ROLES_KEY, ContributorNavigationController)).toBeUndefined();
  });

  it('resolves for a customer without admin entries', async () => {
    await controller.list({ user: { id: 'u-1', roles: [UserRole.USER] } } as never);

    expect(addonNavigation.resolveForUser).toHaveBeenCalledWith({ userId: 'u-1', isAdmin: false });
  });

  it.each([UserRole.ADMIN, UserRole.MANAGER])('resolves admin entries for %s', async (role) => {
    await controller.list({ user: { id: 'staff-1', roles: [role] } } as never);

    expect(addonNavigation.resolveForUser).toHaveBeenCalledWith({ userId: 'staff-1', isAdmin: true });
  });

  it('rejects requests without a user (API key auth)', async () => {
    await expect(controller.list({ apiKeyAuthenticated: true } as never)).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined)).rejects.toThrow(BadRequestException);
    expect(addonNavigation.resolveForUser).not.toHaveBeenCalled();
  });
});
