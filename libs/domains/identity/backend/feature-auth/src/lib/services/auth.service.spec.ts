import { UserRole, createConfirmationCode, validateConfirmationCode } from '@forepath/identity/backend';
import { HttpException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import * as totpUtils from '../utils/totp.utils';

import { AuthService } from './auth.service';

describe('AuthService', () => {
  const mockUsersRepository = {
    findByEmail: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
    countByTenant: jest.fn(),
    findByIdOrThrow: jest.fn(),
    incrementTokenVersion: jest.fn(),
    consumePasswordResetToken: jest.fn(),
    consumeEmailConfirmationToken: jest.fn(),
    consumeLogin2faEmailToken: jest.fn(),
    recordTotpStep: jest.fn(),
  };
  const mockRevokedUserTokensRepository = {
    revoke: jest.fn(),
  };
  const mockUsersService = {
    create: jest.fn(),
    validatePassword: jest.fn(),
  };
  const mockJwtService = {
    sign: jest.fn().mockReturnValue('jwt-token'),
  };
  const mockPersonalAccessTokenService = {
    verifyToken: jest.fn(),
  };
  const mockEmailDispatcher = {
    publishEmail: jest.fn(),
  };
  const issuedSession = {
    accessToken: 'session-jwt',
    expiresIn: 900,
    csrfToken: 'csrf-token',
    sessionId: 'sid-1',
    refreshToken: 'fp_rs_token',
    refreshExpiresIn: 2_592_000,
  };
  const mockUserSessionService = {
    startSession: jest.fn(),
    revokeSession: jest.fn(),
    invalidateUserSessions: jest.fn(),
    getSessionStartedAt: jest.fn(),
  };
  const mockThrottle = {
    assertNotLocked: jest.fn(),
    recordFailure: jest.fn(),
    recordSuccess: jest.fn(),
    tryReserveEmail: jest.fn(),
    releaseEmail: jest.fn(),
  };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    mockEmailDispatcher.publishEmail.mockResolvedValue(undefined);
    mockUserSessionService.startSession.mockResolvedValue(issuedSession);
    mockUserSessionService.invalidateUserSessions.mockResolvedValue(1);
    mockThrottle.assertNotLocked.mockResolvedValue(undefined);
    mockThrottle.recordFailure.mockResolvedValue(undefined);
    mockThrottle.recordSuccess.mockResolvedValue(undefined);
    mockThrottle.tryReserveEmail.mockResolvedValue(true);
    mockThrottle.releaseEmail.mockResolvedValue(undefined);
    mockUsersRepository.recordTotpStep.mockResolvedValue(true);
    service = new AuthService(
      mockUsersRepository as any,
      mockRevokedUserTokensRepository as any,
      mockUsersService as any,
      mockJwtService as any,
      mockPersonalAccessTokenService as any,
      mockUserSessionService as any,
      mockThrottle as any,
      mockEmailDispatcher as any,
    );
  });

  it('rejects login when account is locked (password correct)', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'locked@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: new Date('2026-01-02T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await expect(service.login('locked@example.com', 'password123')).rejects.toThrow(UnauthorizedException);
    await expect(service.login('locked@example.com', 'password123')).rejects.toThrow(
      'This account is locked. Please contact an administrator.',
    );
  });

  it('answers a locked account with a wrong password generically and counts the failure', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'locked@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: new Date('2026-01-02T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
    });
    mockUsersService.validatePassword.mockResolvedValue(false);

    await expect(service.login('locked@example.com', 'wrong')).rejects.toThrow('Invalid email or password');
    expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-1', 'password');
  });

  it('answers external accounts generically after a dummy bcrypt compare', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-ext',
      email: 'ext@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      passwordHash: null,
      externalProvider: 'saml',
      externalSubject: 'idp-subject',
    });

    await expect(service.login('ext@example.com', 'whatever')).rejects.toThrow('Invalid email or password');
    expect(mockUsersService.validatePassword).toHaveBeenCalledWith('whatever', expect.stringMatching(/^\$2b\$12\$/));
    expect(mockThrottle.recordFailure).not.toHaveBeenCalled();
  });

  it('refuses password login while the account is throttled, without checking the password', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'active@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
    });
    mockThrottle.assertNotLocked.mockRejectedValue(new HttpException({ code: 'AUTH_THROTTLED' }, 429));

    await expect(service.login('active@example.com', 'password123')).rejects.toMatchObject({ status: 429 });
    expect(mockUsersService.validatePassword).not.toHaveBeenCalled();
  });

  it('returns token for unlocked confirmed user with valid password when force 2FA is disabled', async () => {
    process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-2',
      email: 'active@example.com',
      role: UserRole.ADMIN,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 0,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    const result = await service.login('active@example.com', 'password123');

    expect(mockUsersService.validatePassword).toHaveBeenCalledWith('password123', '$2b$12$hash');
    expect(mockUserSessionService.startSession).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-2' }), 'pwd');
    expect(mockThrottle.recordSuccess).toHaveBeenCalledWith('user-2', 'password');
    expect(result).toEqual({
      user: { id: 'user-2', email: 'active@example.com', role: UserRole.ADMIN },
      session: issuedSession,
    });
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
  });

  it('challenges with email 2FA when force is enabled and no code is provided', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-2fa',
      email: 'twofa@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 0,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockUsersRepository.update.mockResolvedValue({});

    try {
      await service.login('twofa@example.com', 'password123');
      fail('expected UnauthorizedException');
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect((error as UnauthorizedException).getResponse()).toEqual(
        expect.objectContaining({
          code: 'LOGIN_2FA_REQUIRED',
          method: 'email',
        }),
      );
    }

    expect(mockEmailDispatcher.publishEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'user.login_2fa_requested',
        templateKey: 'login-2fa',
      }),
    );
    expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
  });

  const twoFactorUser = (overrides: Record<string, unknown> = {}) => ({
    id: 'user-2fa',
    email: 'twofa@example.com',
    role: UserRole.USER,
    emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
    lockedAt: null,
    passwordHash: '$2b$12$hash',
    tokenVersion: 0,
    ...overrides,
  });

  it('keeps asking for the code mailed moments ago while the per-account email limit is reached', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersRepository.findByEmail.mockResolvedValue(
      twoFactorUser({ login2faEmailToken: 'hash', login2faEmailTokenExpiresAt: new Date(Date.now() + 5 * 60_000) }),
    );
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockThrottle.tryReserveEmail.mockResolvedValue(false);

    await expect(service.login('twofa@example.com', 'password123')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'LOGIN_2FA_REQUIRED', method: 'email' }),
    });
    expect(mockThrottle.tryReserveEmail).toHaveBeenCalledWith('user-2fa', 'second_factor_email');
    expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
  });

  it('answers 429 with a retry hint when the email limit is reached and no usable code is outstanding', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersRepository.findByEmail.mockResolvedValue(twoFactorUser({ login2faEmailToken: null }));
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockThrottle.tryReserveEmail.mockResolvedValue(false);

    await expect(service.login('twofa@example.com', 'password123')).rejects.toMatchObject({
      status: 429,
      response: expect.objectContaining({ code: 'AUTH_THROTTLED', retryAfterSeconds: 60 }),
    });
    expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
  });

  it('rejects invalid TOTP with LOGIN_2FA_INVALID instead of a fresh challenge', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(null);
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-totp',
      email: 'totp@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 0,
      totpSecret: 'JBSWY3DPEHPK3PXP',
      totpEnabledAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    try {
      await service.login('totp@example.com', 'password123', { code: '000000' });
      fail('expected UnauthorizedException');
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect((error as UnauthorizedException).getResponse()).toEqual(
        expect.objectContaining({
          code: 'LOGIN_2FA_INVALID',
          method: 'totp',
        }),
      );
    }

    expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-totp', 'second_factor');
    expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
  });

  it('rejects a replayed TOTP code (same or older time step)', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(1000);
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-totp',
      email: 'totp@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
      totpSecret: 'JBSWY3DPEHPK3PXP',
      totpEnabledAt: new Date('2026-01-02T00:00:00.000Z'),
      totpLastUsedStep: 1000,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await expect(service.login('totp@example.com', 'password123', { code: '123456' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'LOGIN_2FA_INVALID' }),
    });
    expect(mockUsersRepository.recordTotpStep).not.toHaveBeenCalled();
  });

  it('rejects a TOTP code whose step another request recorded first', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(1001);
    mockUsersRepository.recordTotpStep.mockResolvedValue(false);
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-totp',
      email: 'totp@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
      totpSecret: 'JBSWY3DPEHPK3PXP',
      totpEnabledAt: new Date('2026-01-02T00:00:00.000Z'),
      totpLastUsedStep: 1000,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await expect(service.login('totp@example.com', 'password123', { code: '123456' })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockUsersRepository.recordTotpStep).toHaveBeenCalledWith('user-totp', 1001);
  });

  it('fails closed when login 2FA email cannot be published', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-2fa',
      email: 'twofa@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 0,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockUsersRepository.update.mockResolvedValue({});
    mockEmailDispatcher.publishEmail.mockRejectedValue(new Error('smtp down'));

    await expect(service.login('twofa@example.com', 'password123')).rejects.toThrow(ServiceUnavailableException);
    expect(mockUsersRepository.update).toHaveBeenCalledWith(
      'user-2fa',
      expect.objectContaining({
        login2faEmailToken: null,
        login2faEmailTokenExpiresAt: null,
      }),
    );
    expect(mockThrottle.releaseEmail).toHaveBeenCalledWith('user-2fa', 'second_factor_email');
    expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
  });

  it('rejects personal access token secrets on interactive login', async () => {
    await expect(service.login('user@example.com', 'fp_pat_abcdefghijklmnop')).rejects.toThrow(UnauthorizedException);
    expect(mockUsersRepository.findByEmail).not.toHaveBeenCalled();
  });

  it('exchanges a personal access token for a machine JWT', async () => {
    mockPersonalAccessTokenService.verifyToken.mockResolvedValue({
      user: {
        id: 'user-3',
        email: 'pat@example.com',
        role: UserRole.ADMIN,
        tokenVersion: 0,
      },
      scopes: ['usage:write'],
      patId: 'pat-1',
    });

    const result = await service.exchangePat('fp_pat_secret');

    expect(mockJwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'user-3',
        amr: ['pat'],
        scopes: ['usage:write'],
      }),
      expect.any(Object),
    );
    expect(result).toEqual({
      access_token: 'jwt-token',
      user: { id: 'user-3', email: 'pat@example.com', role: UserRole.ADMIN },
      scopes: ['usage:write'],
    });
  });

  it('rejects login when email is not confirmed after valid password', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-unconfirmed',
      email: 'pending@example.com',
      role: UserRole.USER,
      emailConfirmedAt: null,
      lockedAt: null,
      passwordHash: '$2b$12$hash',
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await expect(service.login('pending@example.com', 'password123')).rejects.toThrow(UnauthorizedException);
    await expect(service.login('pending@example.com', 'password123')).rejects.toThrow(
      'Email not confirmed. Please confirm your email before logging in.',
    );
    expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
  });

  it('keeps invalid credentials response for non-existing user', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue(null);

    await expect(service.login('missing@example.com', 'password123')).rejects.toThrow(UnauthorizedException);
    await expect(service.login('missing@example.com', 'password123')).rejects.toThrow('Invalid email or password');
    // Same bcrypt work as for existing accounts (no enumeration by timing).
    expect(mockUsersService.validatePassword).toHaveBeenCalledWith('password123', expect.stringMatching(/^\$2b\$12\$/));
    expect(mockThrottle.recordFailure).not.toHaveBeenCalled();
  });

  it('revokes only the current session by default on logout', async () => {
    const expiresAt = new Date('2026-12-31T00:00:00.000Z');

    await service.logout('user-1', { sessionId: 'sid-1', jti: 'session-1', tokenExpiresAt: expiresAt });

    expect(mockUserSessionService.revokeSession).toHaveBeenCalledWith('sid-1', 'logout');
    expect(mockRevokedUserTokensRepository.revoke).toHaveBeenCalledWith('session-1', 'user-1', expiresAt);
    expect(mockUserSessionService.invalidateUserSessions).not.toHaveBeenCalled();
  });

  it('ends every session, app session and PAT when logout requests invalidateAllSessions', async () => {
    await service.logout('user-1', { invalidateAllSessions: true, sessionId: 'sid-1', jti: 'session-1' });

    expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith('user-1', 'all', 'logout_all');
    expect(mockRevokedUserTokensRepository.revoke).not.toHaveBeenCalled();
    expect(mockUserSessionService.revokeSession).not.toHaveBeenCalled();
  });

  it('invalidates sessions and app sessions (not PATs) and re-issues the session on changePassword', async () => {
    mockUsersRepository.findByIdOrThrow.mockResolvedValueOnce({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      passwordHash: '$2b$12$hash',
    });
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockUsersRepository.update.mockResolvedValue(undefined);
    mockUsersRepository.incrementTokenVersion.mockResolvedValue(2);
    mockUsersRepository.findByIdOrThrow.mockResolvedValueOnce({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      tokenVersion: 2,
    });

    const result = await service.changePassword('user-1', 'old-pass', 'new-pass', 'new-pass');

    expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith(
      'user-1',
      'credentials',
      'password_changed',
    );
    expect(mockUserSessionService.startSession).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'user-1', tokenVersion: 2 }),
      'pwd',
    );
    expect(result).toEqual({
      message: 'Password changed successfully.',
      session: issuedSession,
    });
  });

  it('rejects changePassword when confirmation does not match', async () => {
    await expect(service.changePassword('user-1', 'old-pass', 'new-pass', 'other-pass')).rejects.toThrow(
      'New password and confirmation do not match',
    );
    expect(mockUsersRepository.findByIdOrThrow).not.toHaveBeenCalled();
  });

  it('rejects changePassword when new password equals current password', async () => {
    await expect(service.changePassword('user-1', 'same-pass', 'same-pass', 'same-pass')).rejects.toThrow(
      'New password must be different from the current password',
    );
    expect(mockUsersRepository.findByIdOrThrow).not.toHaveBeenCalled();
  });

  it('rejects changePassword when current password is incorrect', async () => {
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'a@b.com',
      role: UserRole.USER,
      passwordHash: '$2b$12$hash',
    });
    mockUsersService.validatePassword.mockResolvedValue(false);

    await expect(service.changePassword('user-1', 'wrong', 'new-pass', 'new-pass')).rejects.toThrow(
      'Current password is incorrect',
    );
    expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-1', 'password');
  });

  it('invalidates all sessions via invalidateAllSessions (default: everything incl. PATs)', async () => {
    const result = await service.invalidateAllSessions('user-1');

    expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith('user-1', 'all', 'logout_all');
    expect(result).toBe(1);
  });

  it('returns emailConfirmed true for the first registered account', async () => {
    mockUsersService.create.mockResolvedValue({
      id: 'admin-1',
      email: 'admin@example.com',
      role: UserRole.ADMIN,
      emailConfirmedAt: '2026-01-01T00:00:00.000Z',
    });

    const result = await service.register('admin@example.com', 'password123');

    // Role / first-user decision happens atomically inside UsersService.create.
    expect(mockUsersService.create).toHaveBeenCalledWith({ email: 'admin@example.com', password: 'password123' });
    expect(result).toEqual({
      user: { id: 'admin-1', email: 'admin@example.com', role: UserRole.ADMIN },
      message: 'Account created successfully. You can log in immediately.',
      emailConfirmed: true,
    });
  });

  it('returns emailConfirmed false for subsequent registrations', async () => {
    mockUsersService.create.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      role: UserRole.USER,
      emailConfirmedAt: null,
    });

    const result = await service.register('user@example.com', 'password123');

    expect(mockUsersService.create).toHaveBeenCalledWith({ email: 'user@example.com', password: 'password123' });
    expect(result).toEqual({
      user: { id: 'user-1', email: 'user@example.com', role: UserRole.USER },
      message:
        'Account created. Please confirm your email before logging in. Check your inbox for the confirmation code.',
      emailConfirmed: false,
    });
  });

  it('publishes password reset email when account exists', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
    });
    mockUsersRepository.update.mockResolvedValue(undefined);

    const result = await service.requestPasswordReset('user@example.com');

    expect(mockUsersRepository.update).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        passwordResetToken: expect.any(String),
        passwordResetTokenExpiresAt: expect.any(Date),
      }),
    );
    expect(mockEmailDispatcher.publishEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'user.password_reset_requested',
        to: 'user@example.com',
        templateKey: 'password-reset',
        templateContext: expect.objectContaining({ code: expect.any(String) }),
      }),
    );
    expect(result.message).toContain('password reset code');
  });

  it('does not publish password reset email when account does not exist', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue(null);

    const result = await service.requestPasswordReset('missing@example.com');

    expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    expect(mockThrottle.tryReserveEmail).not.toHaveBeenCalled();
    expect(result.message).toContain('password reset code');
  });

  it('answers the same but sends nothing while the per-account reset email limit is reached', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
    });
    mockThrottle.tryReserveEmail.mockResolvedValue(false);

    const result = await service.requestPasswordReset('user@example.com');

    expect(mockThrottle.tryReserveEmail).toHaveBeenCalledWith('user-1', 'reset_email');
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
    expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    expect(result.message).toContain('password reset code');
  });

  it('rejects TOTP setup when authenticator is already enabled', async () => {
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
      totpSecret: 'EXISTINGSECRET',
      totpEnabledAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await expect(service.setupTotp('user-1', 'password123')).rejects.toThrow(
      'Authenticator two-factor authentication is already enabled',
    );
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
  });

  it('rejects TOTP setup when current password is incorrect', async () => {
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
      totpSecret: null,
      totpEnabledAt: null,
    });
    mockUsersService.validatePassword.mockResolvedValue(false);

    await expect(service.setupTotp('user-1', 'wrong')).rejects.toThrow('Current password is incorrect');
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
  });

  it('allows TOTP setup when not yet enabled and stores a provisional secret', async () => {
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
      totpSecret: null,
      totpEnabledAt: null,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockUsersRepository.update.mockResolvedValue(undefined);

    const result = await service.setupTotp('user-1', 'password123');

    expect(result.secret).toEqual(expect.any(String));
    expect(result.otpauthUrl).toContain('otpauth://totp/');
    expect(mockUsersRepository.update).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        totpSecret: result.secret,
        totpEnabledAt: null,
      }),
    );
  });

  it('rejects email 2FA disable when current password is incorrect', async () => {
    process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
      email2faEnabledAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    mockUsersService.validatePassword.mockResolvedValue(false);

    await expect(service.disableEmail2fa('user-1', 'wrong')).rejects.toThrow('Current password is incorrect');
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
  });

  it('rejects email 2FA disable when force login 2FA is enabled', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: '$2b$12$hash',
      email2faEnabledAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    await expect(service.disableEmail2fa('user-1', 'password123')).rejects.toThrow(
      'Email two-factor authentication is required by our organization',
    );
    expect(mockUsersService.validatePassword).not.toHaveBeenCalled();
    expect(mockUsersRepository.update).not.toHaveBeenCalled();
  });

  describe('atomic confirmation-code consume', () => {
    async function issueCode(): Promise<{ code: string; tokenHash: string }> {
      const { code, hash } = createConfirmationCode();
      const tokenHash = await hash;
      const valid = await validateConfirmationCode(code, tokenHash);

      expect(valid).toBe(true);

      return { code, tokenHash };
    }

    it('resets password when consumePasswordResetToken succeeds', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        passwordResetToken: tokenHash,
        passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('$2b$12$newpassword' as never);
      mockUsersRepository.consumePasswordResetToken.mockResolvedValue(true);
      mockUsersRepository.incrementTokenVersion.mockResolvedValue(1);

      const result = await service.resetPassword('user@example.com', code, 'new-password');

      expect(mockUsersRepository.consumePasswordResetToken).toHaveBeenCalledWith(
        'user-1',
        tokenHash,
        '$2b$12$newpassword',
      );
      expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith('user-1', 'all', 'password_reset');
      expect(mockThrottle.recordSuccess).toHaveBeenCalledWith('user-1', 'password_reset');
      expect(mockThrottle.recordSuccess).toHaveBeenCalledWith('user-1', 'password');
      expect(result.message).toContain('Password reset successfully');
    });

    it('rejects password reset when consumePasswordResetToken loses the race', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        passwordResetToken: tokenHash,
        passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      jest.spyOn(bcrypt, 'hash').mockResolvedValue('$2b$12$newpassword' as never);
      mockUsersRepository.consumePasswordResetToken.mockResolvedValue(false);

      await expect(service.resetPassword('user@example.com', code, 'new-password')).rejects.toThrow(
        'Invalid or expired reset code',
      );
      expect(mockUsersRepository.consumePasswordResetToken).toHaveBeenCalled();
      expect(mockUserSessionService.invalidateUserSessions).not.toHaveBeenCalled();
    });

    it('counts a wrong reset code as failure', async () => {
      const { tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        passwordResetToken: tokenHash,
        passwordResetTokenExpiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.resetPassword('user@example.com', 'ZZZZZZ', 'new-password')).rejects.toThrow(
        'Invalid or expired reset code',
      );
      expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-1', 'password_reset');
      expect(mockUsersRepository.consumePasswordResetToken).not.toHaveBeenCalled();
    });

    it('rejects an expired email confirmation code', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        emailConfirmationToken: tokenHash,
        emailConfirmationTokenExpiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.confirmEmail('user@example.com', code)).rejects.toThrow(
        'Invalid or expired confirmation code',
      );
      expect(mockUsersRepository.consumeEmailConfirmationToken).not.toHaveBeenCalled();
    });

    it('counts a wrong email confirmation code as failure', async () => {
      const { tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        emailConfirmationToken: tokenHash,
      });

      await expect(service.confirmEmail('user@example.com', 'ZZZZZZ')).rejects.toThrow(
        'Invalid or expired confirmation code',
      );
      expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-1', 'email_confirmation');
    });

    it('confirms email when consumeEmailConfirmationToken succeeds', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        emailConfirmationToken: tokenHash,
      });
      mockUsersRepository.consumeEmailConfirmationToken.mockResolvedValue(true);

      const result = await service.confirmEmail('user@example.com', code);

      expect(mockUsersRepository.consumeEmailConfirmationToken).toHaveBeenCalledWith('user-1', tokenHash);
      expect(result.message).toContain('Email confirmed successfully');
    });

    it('rejects email confirm when consumeEmailConfirmationToken loses the race', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        emailConfirmationToken: tokenHash,
      });
      mockUsersRepository.consumeEmailConfirmationToken.mockResolvedValue(false);

      await expect(service.confirmEmail('user@example.com', code)).rejects.toThrow(
        'Invalid or expired confirmation code',
      );
      expect(mockUsersRepository.consumeEmailConfirmationToken).toHaveBeenCalled();
    });

    it('enables email 2FA when consumeLogin2faEmailToken succeeds', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByIdOrThrow.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        email2faEnabledAt: null,
        login2faEmailToken: tokenHash,
        login2faEmailTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      mockUsersRepository.consumeLogin2faEmailToken.mockResolvedValue(true);

      const result = await service.beginOrConfirmEmail2fa('user-1', code);

      expect(mockUsersRepository.consumeLogin2faEmailToken).toHaveBeenCalledWith(
        'user-1',
        tokenHash,
        expect.objectContaining({ email2faEnabledAt: expect.any(Date) }),
      );
      expect(result.message).toContain('Email two-factor authentication enabled');
    });

    it('rejects email 2FA enable when consumeLogin2faEmailToken loses the race', async () => {
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByIdOrThrow.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        email2faEnabledAt: null,
        login2faEmailToken: tokenHash,
        login2faEmailTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      mockUsersRepository.consumeLogin2faEmailToken.mockResolvedValue(false);

      await expect(service.beginOrConfirmEmail2fa('user-1', code)).rejects.toThrow(UnauthorizedException);
      expect(mockUsersRepository.consumeLogin2faEmailToken).toHaveBeenCalled();
    });

    it('consumes login email 2FA token on successful login', async () => {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-2fa',
        email: 'twofa@example.com',
        role: UserRole.USER,
        emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
        lockedAt: null,
        passwordHash: '$2b$12$hash',
        tokenVersion: 0,
        login2faEmailToken: tokenHash,
        login2faEmailTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      mockUsersService.validatePassword.mockResolvedValue(true);
      mockUsersRepository.consumeLogin2faEmailToken.mockResolvedValue(true);

      const result = await service.login('twofa@example.com', 'password123', { code });

      expect(mockUsersRepository.consumeLogin2faEmailToken).toHaveBeenCalledWith('user-2fa', tokenHash, {});
      expect(result.session).toBe(issuedSession);
    });

    it('rejects login when login email 2FA consume loses the race', async () => {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;
      const { code, tokenHash } = await issueCode();

      mockUsersRepository.findByEmail.mockResolvedValue({
        id: 'user-2fa',
        email: 'twofa@example.com',
        role: UserRole.USER,
        emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
        lockedAt: null,
        passwordHash: '$2b$12$hash',
        tokenVersion: 0,
        login2faEmailToken: tokenHash,
        login2faEmailTokenExpiresAt: new Date(Date.now() + 60_000),
      });
      mockUsersService.validatePassword.mockResolvedValue(true);
      mockUsersRepository.consumeLogin2faEmailToken.mockResolvedValue(false);

      try {
        await service.login('twofa@example.com', 'password123', { code });
        fail('expected UnauthorizedException');
      } catch (error) {
        expect(error).toBeInstanceOf(UnauthorizedException);
        expect((error as UnauthorizedException).getResponse()).toEqual(
          expect.objectContaining({
            code: 'LOGIN_2FA_INVALID',
            method: 'email',
          }),
        );
      }

      expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
    });
  });

  describe('app grant second factor and app tokens', () => {
    const appCodes = { required: 'APP_AUTHORIZATION_2FA_REQUIRED', invalid: 'APP_AUTHORIZATION_2FA_INVALID' };
    const baseUser = {
      id: 'user-9',
      email: 'grant@example.com',
      role: UserRole.USER,
      passwordHash: '$2b$12$hash',
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      tokenVersion: 3,
    };
    let originalForce: string | undefined;

    beforeEach(() => {
      originalForce = process.env.DISABLE_FORCE_LOGIN_2FA;
    });

    afterEach(() => {
      if (originalForce === undefined) {
        delete process.env.DISABLE_FORCE_LOGIN_2FA;
      } else {
        process.env.DISABLE_FORCE_LOGIN_2FA = originalForce;
      }
    });

    it('uses the login rules: authenticator first, then enabled or forced email, none for external (OIDC / SAML) accounts', async () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      expect(await service.getSecondFactorMethod(baseUser as any)).toBeNull();
      expect(await service.getSecondFactorMethod({ ...baseUser, email2faEnabledAt: new Date() } as any)).toBe('email');
      expect(
        await service.getSecondFactorMethod({ ...baseUser, totpEnabledAt: new Date(), totpSecret: 'SECRET' } as any),
      ).toBe('totp');

      delete process.env.DISABLE_FORCE_LOGIN_2FA;
      expect(await service.getSecondFactorMethod(baseUser as any)).toBe('email');
      expect(
        await service.getSecondFactorMethod({
          ...baseUser,
          passwordHash: undefined,
          externalProvider: 'saml',
          externalSubject: 'idp',
        } as any),
      ).toBeNull();
    });

    it('requires the authenticator code with the app error code', async () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      const user = { ...baseUser, totpEnabledAt: new Date(), totpSecret: 'SECRET' };

      await expect(service.verifySecondFactor(user as any, {}, appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.required, method: 'totp' }),
      });

      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(null);
      await expect(service.verifySecondFactor(user as any, { code: '123456' }, appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.invalid, method: 'totp' }),
      });

      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(1234);
      await expect(service.verifySecondFactor(user as any, { code: '123456' }, appCodes)).resolves.toBeUndefined();
    });

    it('sends an email code when email 2FA applies and no code was given', async () => {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;

      await expect(service.verifySecondFactor({ ...baseUser } as any, {}, appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.required, method: 'email' }),
      });
      expect(mockEmailDispatcher.publishEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'grant@example.com', templateKey: 'login-2fa' }),
      );
    });

    it('passes without a second factor', async () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';

      await expect(service.verifySecondFactor(baseUser as any, {}, appCodes)).resolves.toBeUndefined();
    });

    it('issues short-lived app access JWTs marked as scoped machine tokens', () => {
      const result = service.issueAppAccessToken(baseUser as any, {
        scopes: ['tickets:read'],
        appId: 'app-1',
        appSessionId: 'session-1',
      });

      expect(result).toEqual({ accessToken: 'jwt-token', expiresIn: 3600 });
      expect(mockJwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: 'user-9',
          amr: ['pat', 'app'],
          scopes: ['tickets:read'],
          appId: 'app-1',
          appSessionId: 'session-1',
          tv: 3,
        }),
        expect.objectContaining({ expiresIn: 3600 }),
      );
    });
  });

  describe('second factor changes', () => {
    const totpUser = {
      id: 'user-1',
      email: 'user@example.com',
      role: UserRole.USER,
      passwordHash: '$2b$12$hash',
      totpSecret: 'JBSWY3DPEHPK3PXP',
      totpEnabledAt: new Date('2026-01-01T00:00:00.000Z'),
      tokenVersion: 4,
    };

    it('disables the authenticator only with the current password and a valid code, then re-issues the session', async () => {
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(totpUser);
      mockUsersService.validatePassword.mockResolvedValue(true);
      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(2000);

      const result = await service.disableTotp('user-1', '123456', 'password123');

      expect(mockUsersService.validatePassword).toHaveBeenCalledWith('password123', '$2b$12$hash');
      expect(mockUsersRepository.update).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ totpSecret: null, totpEnabledAt: null, totpLastUsedStep: null }),
      );
      expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith(
        'user-1',
        'interactive',
        'second_factor_changed',
      );
      expect(result).toEqual({ message: 'Authenticator two-factor authentication disabled.', session: issuedSession });
    });

    it('refuses to disable the authenticator with a wrong current password', async () => {
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(totpUser);
      mockUsersService.validatePassword.mockResolvedValue(false);

      await expect(service.disableTotp('user-1', '123456', 'wrong')).rejects.toThrow('Current password is incorrect');
      expect(mockUsersRepository.update).not.toHaveBeenCalled();
    });

    it('refuses to disable the authenticator with a wrong code and counts it', async () => {
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(totpUser);
      mockUsersService.validatePassword.mockResolvedValue(true);
      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(null);

      await expect(service.disableTotp('user-1', '123456', 'password123')).rejects.toThrow(
        'Invalid authenticator code',
      );
      expect(mockThrottle.recordFailure).toHaveBeenCalledWith('user-1', 'second_factor');
      expect(mockUsersRepository.update).not.toHaveBeenCalled();
    });

    it('disables email 2FA with the password, ends other sessions and re-issues the current one', async () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      mockUsersRepository.findByIdOrThrow.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        role: UserRole.USER,
        passwordHash: '$2b$12$hash',
        email2faEnabledAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      mockUsersService.validatePassword.mockResolvedValue(true);

      const result = await service.disableEmail2fa('user-1', 'password123');

      expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith(
        'user-1',
        'interactive',
        'second_factor_changed',
      );
      expect(mockUserSessionService.startSession).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'user-1' }),
        'pwd',
      );
      expect(result.session).toBe(issuedSession);
      delete process.env.DISABLE_FORCE_LOGIN_2FA;
    });
  });

  describe('assertStepUp', () => {
    const originalMethod = process.env.AUTHENTICATION_METHOD;
    const passwordUser = {
      id: 'user-1',
      email: 'user@example.com',
      role: UserRole.USER,
      passwordHash: '$2b$12$hash',
    };

    afterEach(() => {
      if (originalMethod === undefined) {
        delete process.env.AUTHENTICATION_METHOD;
      } else {
        process.env.AUTHENTICATION_METHOD = originalMethod;
      }

      delete process.env.DISABLE_FORCE_LOGIN_2FA;
    });

    it('users mode: requires the current password (STEP_UP_REQUIRED)', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(passwordUser);

      await expect(service.assertStepUp({ id: 'user-1' }, {})).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'STEP_UP_REQUIRED', method: 'password' }),
      });
    });

    it('users mode: rejects a wrong password', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(passwordUser);
      mockUsersService.validatePassword.mockResolvedValue(false);

      await expect(service.assertStepUp({ id: 'user-1' }, { currentPassword: 'wrong' })).rejects.toThrow(
        'Current password is incorrect',
      );
    });

    it('users mode: asks for the second factor with the step-up codes', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      mockUsersRepository.findByIdOrThrow.mockResolvedValue({
        ...passwordUser,
        totpEnabledAt: new Date(),
        totpSecret: 'JBSWY3DPEHPK3PXP',
      });
      mockUsersService.validatePassword.mockResolvedValue(true);

      await expect(service.assertStepUp({ id: 'user-1' }, { currentPassword: 'password123' })).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'STEP_UP_2FA_REQUIRED', method: 'totp' }),
      });

      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(null);
      await expect(
        service.assertStepUp({ id: 'user-1' }, { currentPassword: 'password123', code: '123456' }),
      ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'STEP_UP_2FA_INVALID' }) });
    });

    it('users mode: passes with password and no second factor', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      mockUsersRepository.findByIdOrThrow.mockResolvedValue(passwordUser);
      mockUsersService.validatePassword.mockResolvedValue(true);

      await expect(service.assertStepUp({ id: 'user-1' }, { currentPassword: 'password123' })).resolves.toBeUndefined();
    });

    it('saml mode: requires a sign-in younger than 10 minutes', async () => {
      process.env.AUTHENTICATION_METHOD = 'saml';
      mockUserSessionService.getSessionStartedAt.mockResolvedValue(new Date(Date.now() - 60_000));

      await expect(service.assertStepUp({ id: 'user-1', sid: 'sid-1' }, {})).resolves.toBeUndefined();
      expect(mockUserSessionService.getSessionStartedAt).toHaveBeenCalledWith('sid-1', 'user-1');

      mockUserSessionService.getSessionStartedAt.mockResolvedValue(new Date(Date.now() - 11 * 60_000));
      await expect(service.assertStepUp({ id: 'user-1', sid: 'sid-1' }, {})).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'STEP_UP_REQUIRED', method: 'reauthenticate' }),
      });

      await expect(service.assertStepUp({ id: 'user-1' }, {})).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'STEP_UP_REQUIRED' }),
      });
    });

    it('oidc mode: no local step-up', async () => {
      process.env.AUTHENTICATION_METHOD = 'oidc';

      await expect(service.assertStepUp({ id: 'user-1' }, {})).resolves.toBeUndefined();
      expect(mockUsersRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });
  });
});
