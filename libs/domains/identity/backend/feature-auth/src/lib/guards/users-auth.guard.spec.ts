import { UserRole } from '@forepath/identity/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

import { RevokedUserTokensRepository } from '../repositories/revoked-user-tokens.repository';
import { UsersRepository } from '../repositories/users.repository';

import { UsersAuthGuard } from './users-auth.guard';

describe('UsersAuthGuard', () => {
  const appAuthorizationService = { assertAppJwtActive: jest.fn() };
  let guard: UsersAuthGuard;
  let jwtService: jest.Mocked<Pick<JwtService, 'verifyAsync'>>;
  let reflector: jest.Mocked<Pick<Reflector, 'getAllAndOverride'>>;
  let usersRepository: jest.Mocked<Pick<UsersRepository, 'findById'>>;
  let revokedUserTokensRepository: jest.Mocked<Pick<RevokedUserTokensRepository, 'isRevoked'>>;
  let originalAuthMethod: string | undefined;
  const createExecutionContext = (request: Record<string, unknown>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => request,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    }) as Parameters<UsersAuthGuard['canActivate']>[0];

  beforeEach(() => {
    originalAuthMethod = process.env.AUTHENTICATION_METHOD;
    process.env.AUTHENTICATION_METHOD = 'users';

    jwtService = { verifyAsync: jest.fn() };
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    usersRepository = { findById: jest.fn() };
    revokedUserTokensRepository = { isRevoked: jest.fn().mockResolvedValue(false) };
    const personalAccessTokenService = {
      assertPatJwtActive: jest.fn().mockResolvedValue({ scopes: ['usage:write'] }),
    };

    guard = new UsersAuthGuard(
      jwtService as unknown as JwtService,
      reflector as unknown as Reflector,
      usersRepository as unknown as UsersRepository,
      revokedUserTokensRepository as unknown as RevokedUserTokensRepository,
      personalAccessTokenService as never,
      appAuthorizationService as never,
    );
  });

  afterEach(() => {
    if (originalAuthMethod !== undefined) {
      process.env.AUTHENTICATION_METHOD = originalAuthMethod;
    } else {
      delete process.env.AUTHENTICATION_METHOD;
    }

    jest.clearAllMocks();
  });

  it('rejects when token jti is revoked', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
      tv: 1,
      jti: 'session-1',
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    } as never);
    revokedUserTokensRepository.isRevoked.mockResolvedValue(true);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
  });

  describe('refresh session (sid) check', () => {
    const userSessionService = { assertSessionActive: jest.fn() };
    const activeUser = {
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    };

    beforeEach(() => {
      guard = new UsersAuthGuard(
        jwtService as unknown as JwtService,
        reflector as unknown as Reflector,
        usersRepository as unknown as UsersRepository,
        revokedUserTokensRepository as unknown as RevokedUserTokensRepository,
        { assertPatJwtActive: jest.fn() } as never,
        appAuthorizationService as never,
        userSessionService as never,
      );
      usersRepository.findById.mockResolvedValue(activeUser as never);
    });

    it('accepts an access token whose session is active and exposes the sid', async () => {
      const request: Record<string, unknown> = { headers: { authorization: 'Bearer valid.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', roles: [UserRole.USER], tv: 1, sid: 'sid-1' });
      userSessionService.assertSessionActive.mockResolvedValue(undefined);

      await expect(guard.canActivate(createExecutionContext(request))).resolves.toBe(true);
      expect(userSessionService.assertSessionActive).toHaveBeenCalledWith('sid-1', 'user-1');
      expect(request['user']).toEqual(expect.objectContaining({ sid: 'sid-1' }));
    });

    it('rejects an access token whose session was revoked (logout)', async () => {
      const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', roles: [UserRole.USER], tv: 1, sid: 'sid-1' });
      userSessionService.assertSessionActive.mockRejectedValue(
        new UnauthorizedException('Session is no longer valid.'),
      );

      await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
    });

    it('skips the check for tokens without sid', async () => {
      const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', roles: [UserRole.USER], tv: 1 });

      await expect(guard.canActivate(createExecutionContext(request))).resolves.toBe(true);
      expect(userSessionService.assertSessionActive).not.toHaveBeenCalled();
    });
  });

  it('rejects when token version does not match user token version', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
      tv: 0,
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    } as never);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
  });

  it('accepts legacy JWT without tv claim when user token version is 0', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 0,
    } as never);

    const ok = await guard.canActivate(createExecutionContext(request));

    expect(ok).toBe(true);
  });

  it('allows request when JWT is valid and user is not locked', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
    } as never);

    const ok = await guard.canActivate(createExecutionContext(request));

    expect(ok).toBe(true);
    expect(request['user']).toEqual({
      id: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
      amr: ['pwd'],
      scopes: undefined,
      patId: undefined,
      jti: undefined,
      exp: undefined,
    });
  });

  it('uses live DB role instead of JWT roles claim (demotion)', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };
    const personalAccessTokenService = {
      assertPatJwtActive: jest.fn().mockResolvedValue({ scopes: ['invoices:read'] }),
    };

    guard = new UsersAuthGuard(
      jwtService as unknown as JwtService,
      reflector as unknown as Reflector,
      usersRepository as unknown as UsersRepository,
      revokedUserTokensRepository as unknown as RevokedUserTokensRepository,
      personalAccessTokenService as never,
      appAuthorizationService as never,
    );

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.ADMIN],
      amr: ['pat'],
      scopes: ['invoices:read'],
      patId: 'pat-1',
      tv: 1,
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    } as never);

    const ok = await guard.canActivate(createExecutionContext(request));

    expect(ok).toBe(true);
    expect(request['user']).toEqual(
      expect.objectContaining({
        roles: [UserRole.USER],
        amr: ['pat'],
        scopes: ['invoices:read'],
      }),
    );
  });

  it('rejects when user tenant does not match request tenant', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      tenantId: 'default',
      lockedAt: null,
    } as never);

    await runWithTenantId('other', async () => {
      await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
    });
  });

  it('rejects when user is locked', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      lockedAt: new Date(),
    } as never);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow(
      'This account is locked. Please contact an administrator.',
    );
  });

  it('rejects when user no longer exists', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'missing',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue(null);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
  });

  it('skips JWT path when request.user is already set', async () => {
    const request = {
      headers: {},
      user: { id: 'api-key-user', roles: ['admin'] },
    };
    const ok = await guard.canActivate(createExecutionContext(request));

    expect(ok).toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(usersRepository.findById).not.toHaveBeenCalled();
  });

  it('allows Bull Board paths without JWT (HTTP Basic on board routes)', async () => {
    const request = {
      originalUrl: '/admin/queues/api/queues/agent-controller/jobs/clean',
      headers: { authorization: 'Basic YWRtaW46YnVsbG1x' },
    };
    const ok = await guard.canActivate(createExecutionContext(request));

    expect(ok).toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('allows public routes without JWT', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    const ok = await guard.canActivate(createExecutionContext({ headers: {} }));

    expect(ok).toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('under oidc requires synced user id without verifying JWT locally', async () => {
    process.env.AUTHENTICATION_METHOD = 'oidc';

    await expect(guard.canActivate(createExecutionContext({ headers: {} }))).rejects.toThrow(
      'Missing or invalid authorization token',
    );

    const ok = await guard.canActivate(
      createExecutionContext({ headers: {}, user: { id: 'synced-user', roles: ['admin'] } }),
    );

    expect(ok).toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('under oidc does not accept raw IdP claims without a synced local id', async () => {
    process.env.AUTHENTICATION_METHOD = 'oidc';

    await expect(
      guard.canActivate(createExecutionContext({ headers: {}, user: { sub: 'idp-sub', email: 'x@example.com' } })),
    ).rejects.toThrow('Missing or invalid authorization token');
  });

  it('under saml verifies the app session JWT like users mode', async () => {
    process.env.AUTHENTICATION_METHOD = 'saml';

    await expect(guard.canActivate(createExecutionContext({ headers: {} }))).rejects.toThrow(
      'Missing or invalid authorization token',
    );

    jwtService.verifyAsync.mockRejectedValue(new Error('invalid signature'));
    await expect(
      guard.canActivate(createExecutionContext({ headers: { authorization: 'Bearer forged' } })),
    ).rejects.toThrow('Invalid or expired token');
    expect(jwtService.verifyAsync).toHaveBeenCalledWith('forged');
  });

  it.each([
    ['saml', ['pwd']],
    ['users', ['saml']],
  ])('in %s mode rejects interactive sessions issued by the other method (%j)', async (method, amr) => {
    process.env.AUTHENTICATION_METHOD = method;
    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: ['admin'],
      amr,
      tv: 0,
    } as never);

    await expect(
      guard.canActivate(createExecutionContext({ headers: { authorization: 'Bearer old.session' } })),
    ).rejects.toThrow('Session is no longer valid.');
  });

  it('under oidc accepts patAuthenticated sessions', async () => {
    process.env.AUTHENTICATION_METHOD = 'oidc';

    const ok = await guard.canActivate(
      createExecutionContext({ headers: {}, patAuthenticated: true, user: { id: 'u1', amr: ['pat'] } }),
    );

    expect(ok).toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects when authorization token is missing', async () => {
    await expect(guard.canActivate(createExecutionContext({ headers: {} }))).rejects.toThrow(
      'Missing or invalid authorization token',
    );
  });

  it('rejects when JWT verification fails with a generic error', async () => {
    const request = { headers: { authorization: 'Bearer bad.token' } };

    jwtService.verifyAsync.mockRejectedValue(new Error('jwt malformed'));

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Invalid or expired token');
  });

  it('rejects PAT JWT when underlying token was revoked', async () => {
    const request = { headers: { authorization: 'Bearer valid.jwt.token' } };
    const personalAccessTokenService = {
      assertPatJwtActive: jest.fn().mockRejectedValue(new UnauthorizedException('Session is no longer valid.')),
    };

    guard = new UsersAuthGuard(
      jwtService as unknown as JwtService,
      reflector as unknown as Reflector,
      usersRepository as unknown as UsersRepository,
      revokedUserTokensRepository as unknown as RevokedUserTokensRepository,
      personalAccessTokenService as never,
      appAuthorizationService as never,
    );

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.ADMIN],
      amr: ['pat'],
      scopes: ['usage:write'],
      patId: 'pat-1',
      tv: 1,
      jti: 'session-1',
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    } as never);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
    expect(personalAccessTokenService.assertPatJwtActive).toHaveBeenCalledWith('pat-1', 'user-1', ['usage:write']);
  });

  it('uses request.tenantId when validating user tenant', async () => {
    const request = {
      headers: { authorization: 'Bearer valid.jwt.token' },
      tenantId: 'acme',
    };

    jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.USER],
    });
    usersRepository.findById.mockResolvedValue({
      id: 'user-1',
      tenantId: 'default',
      lockedAt: null,
    } as never);

    await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
  });

  describe('app access tokens', () => {
    const appPayload = {
      sub: 'user-1',
      email: 'a@b.com',
      roles: [UserRole.ADMIN],
      amr: ['pat', 'app'],
      scopes: ['tickets:read'],
      appId: 'app-1',
      appSessionId: 'session-1',
      tv: 1,
      jti: 'jwt-1',
    };
    const activeUser = {
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tenantId: 'default',
      lockedAt: null,
      tokenVersion: 1,
    };

    it('validates the app session (not the PAT path) and uses live effective scopes', async () => {
      const request: Record<string, unknown> = { headers: { authorization: 'Bearer app.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue(appPayload);
      usersRepository.findById.mockResolvedValue(activeUser as never);
      appAuthorizationService.assertAppJwtActive.mockResolvedValue({
        scopes: ['tickets:read'],
        appId: 'app-1',
        appSessionId: 'session-1',
      });

      await expect(guard.canActivate(createExecutionContext(request))).resolves.toBe(true);
      expect(appAuthorizationService.assertAppJwtActive).toHaveBeenCalledWith({
        appSessionId: 'session-1',
        appId: 'app-1',
        userId: 'user-1',
        jwtScopes: ['tickets:read'],
      });
      expect(request['user']).toMatchObject({
        id: 'user-1',
        // Live DB role, not the JWT role.
        roles: [UserRole.USER],
        amr: ['pat', 'app'],
        scopes: ['tickets:read'],
        appId: 'app-1',
        appSessionId: 'session-1',
        patId: undefined,
      });
    });

    it('rejects app tokens whose session or grant was revoked', async () => {
      const request = { headers: { authorization: 'Bearer app.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue(appPayload);
      usersRepository.findById.mockResolvedValue(activeUser as never);
      appAuthorizationService.assertAppJwtActive.mockRejectedValue(
        new UnauthorizedException('Session is no longer valid.'),
      );

      await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
    });

    it('rejects app tokens after the user token version changed (password change / logout all)', async () => {
      const request = { headers: { authorization: 'Bearer app.jwt.token' } };

      jwtService.verifyAsync.mockResolvedValue(appPayload);
      usersRepository.findById.mockResolvedValue({ ...activeUser, tokenVersion: 2 } as never);

      await expect(guard.canActivate(createExecutionContext(request))).rejects.toThrow('Session is no longer valid.');
      expect(appAuthorizationService.assertAppJwtActive).not.toHaveBeenCalled();
    });
  });
});
