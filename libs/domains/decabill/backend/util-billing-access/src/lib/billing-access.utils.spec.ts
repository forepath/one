import { UserRole } from '@forepath/shared/backend/util-access';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import {
  canSeeAccountSecurity,
  canSeeInternalCosts,
  ensureAdminForForeignRecord,
  ensureAdmin,
  getAuthenticatedUserFromRequest,
  getUserFromRequest,
  type RequestWithUser,
} from './billing-access.utils';

describe('billing-access.utils', () => {
  it('getUserFromRequest returns api key auth without user id', () => {
    const req = { apiKeyAuthenticated: true } as RequestWithUser;

    expect(getUserFromRequest(req)).toEqual({ isApiKeyAuth: true });
  });

  it('getUserFromRequest returns empty user when not authenticated', () => {
    const req = {} as RequestWithUser;

    expect(getUserFromRequest(req)).toEqual({ isApiKeyAuth: false });
  });

  it('getUserFromRequest maps admin role', () => {
    const req = {
      user: { id: 'admin-1', roles: [UserRole.ADMIN] },
    } as RequestWithUser;

    expect(getUserFromRequest(req)).toEqual({
      userId: 'admin-1',
      userRole: UserRole.ADMIN,
      isApiKeyAuth: false,
      amr: undefined,
      scopes: undefined,
    });
  });

  it('getUserFromRequest maps admin string role', () => {
    const req = {
      user: { id: 'admin-1', roles: ['admin'] },
    } as RequestWithUser;

    expect(getUserFromRequest(req).userRole).toBe(UserRole.ADMIN);
  });

  it('getUserFromRequest maps the manager role (admin wins when both are present)', () => {
    expect(getUserFromRequest({ user: { id: 'm-1', roles: ['manager'] } } as RequestWithUser).userRole).toBe(
      UserRole.MANAGER,
    );
    expect(getUserFromRequest({ user: { id: 'a-1', roles: ['manager', 'admin'] } } as RequestWithUser).userRole).toBe(
      UserRole.ADMIN,
    );
    expect(getUserFromRequest({ user: { id: 'c-1', roles: ['controller'] } } as RequestWithUser).userRole).toBe(
      UserRole.USER,
    );
  });

  it('ensureAdmin allows manager sessions (administration access)', () => {
    expect(() => ensureAdmin({ userId: 'm1', userRole: UserRole.MANAGER, isApiKeyAuth: false })).not.toThrow();
    expect(() =>
      ensureAdminForForeignRecord({ userId: 'm1', userRole: UserRole.MANAGER, isApiKeyAuth: false }, 'invoices:admin'),
    ).not.toThrow();
  });

  it('getAuthenticatedUserFromRequest throws when user id missing', () => {
    expect(() => getAuthenticatedUserFromRequest({} as RequestWithUser)).toThrow(BadRequestException);
  });

  it('ensureAdmin allows api key auth', () => {
    expect(() => ensureAdmin({ isApiKeyAuth: true })).not.toThrow();
  });

  it('ensureAdmin rejects non-admin users', () => {
    expect(() => ensureAdmin({ userId: 'u1', userRole: UserRole.USER, isApiKeyAuth: false })).toThrow(
      ForbiddenException,
    );
  });

  it('ensureAdmin allows password admin sessions', () => {
    expect(() =>
      ensureAdmin({ userId: 'u1', userRole: UserRole.ADMIN, isApiKeyAuth: false, amr: ['pwd'] }),
    ).not.toThrow();
  });

  it('ensureAdmin allows PAT admin when role is admin (scopes enforced by PatScopesGuard)', () => {
    expect(() =>
      ensureAdmin({
        userId: 'u1',
        userRole: UserRole.ADMIN,
        isApiKeyAuth: false,
        amr: ['pat'],
        scopes: ['usage:write'],
      }),
    ).not.toThrow();
  });

  it('ensureAdmin rejects PAT non-admin even with scopes', () => {
    expect(() =>
      ensureAdmin({
        userId: 'u1',
        userRole: UserRole.USER,
        isApiKeyAuth: false,
        amr: ['pat'],
        scopes: ['usage:write'],
      }),
    ).toThrow(ForbiddenException);
  });

  describe('ensureAdminForForeignRecord', () => {
    it('rejects non-admins', () => {
      expect(() =>
        ensureAdminForForeignRecord({ userId: 'u1', userRole: UserRole.USER, isApiKeyAuth: false }, 'invoices:admin'),
      ).toThrow(ForbiddenException);
    });

    it('lets interactive admins through', () => {
      expect(() =>
        ensureAdminForForeignRecord({ userId: 'a1', userRole: UserRole.ADMIN, isApiKeyAuth: false }, 'invoices:admin'),
      ).not.toThrow();
    });

    it('requires the admin scope for admin PATs', () => {
      const pat = (scopes: string[]) => ({
        userId: 'a1',
        userRole: UserRole.ADMIN,
        isApiKeyAuth: false,
        amr: ['pat'],
        scopes,
      });

      expect(() => ensureAdminForForeignRecord(pat(['invoices:write']), 'invoices:admin')).toThrow(
        /Missing: invoices:admin/,
      );
      expect(() => ensureAdminForForeignRecord(pat(['invoices:admin']), 'invoices:admin')).not.toThrow();
    });
  });

  describe('canSeeInternalCosts', () => {
    it('allows admins with a session and the static credential', () => {
      expect(canSeeInternalCosts({ userId: 'a', userRole: UserRole.ADMIN, isApiKeyAuth: false })).toBe(true);
      expect(canSeeInternalCosts({ isApiKeyAuth: true })).toBe(true);
    });

    it('never allows managers or users, whatever the token scopes', () => {
      expect(
        canSeeInternalCosts({
          userId: 'm',
          userRole: UserRole.MANAGER,
          isApiKeyAuth: false,
          amr: ['pat'],
          scopes: ['employee_profile:admin', 'projects:admin'],
        }),
      ).toBe(false);
      expect(canSeeInternalCosts({ userId: 'u', userRole: UserRole.USER, isApiKeyAuth: false })).toBe(false);
    });

    it('requires employee_profile:admin on admin personal access tokens', () => {
      const admin = { userId: 'a', userRole: UserRole.ADMIN, isApiKeyAuth: false, amr: ['pat'] };

      expect(canSeeInternalCosts({ ...admin, scopes: ['projects:admin'] })).toBe(false);
      expect(canSeeInternalCosts({ ...admin, scopes: ['projects:admin', 'employee_profile:admin'] })).toBe(true);
    });
  });

  describe('canSeeAccountSecurity', () => {
    it('allows console sessions and the static credential', () => {
      expect(canSeeAccountSecurity({ userId: 'm', userRole: UserRole.MANAGER, isApiKeyAuth: false })).toBe(true);
      expect(canSeeAccountSecurity({ isApiKeyAuth: true })).toBe(true);
    });

    it('requires users:admin for personal access tokens', () => {
      expect(
        canSeeAccountSecurity({
          userId: 'a',
          userRole: UserRole.ADMIN,
          isApiKeyAuth: false,
          amr: ['pat'],
          scopes: ['customer_profile:admin'],
        }),
      ).toBe(false);
      expect(
        canSeeAccountSecurity({
          userId: 'a',
          userRole: UserRole.ADMIN,
          isApiKeyAuth: false,
          amr: ['pat'],
          scopes: ['customer_profile:admin', 'users:admin'],
        }),
      ).toBe(true);
    });
  });
});
