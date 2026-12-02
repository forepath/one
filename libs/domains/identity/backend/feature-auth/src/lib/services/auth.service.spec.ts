import { createHash } from 'node:crypto';

import { UserRole, createConfirmationCode, validateConfirmationCode } from '@forepath/identity/backend';
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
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
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    mockEmailDispatcher.publishEmail.mockResolvedValue(undefined);
    service = new AuthService(
      mockUsersRepository as any,
      mockRevokedUserTokensRepository as any,
      mockUsersService as any,
      mockJwtService as any,
      mockPersonalAccessTokenService as any,
      mockEmailDispatcher as any,
    );
  });

  it('rejects login when account is locked', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'locked@example.com',
      role: UserRole.USER,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: new Date('2026-01-02T00:00:00.000Z'),
      passwordHash: '$2b$12$hash',
    });

    await expect(service.login('locked@example.com', 'password123')).rejects.toThrow(UnauthorizedException);
    await expect(service.login('locked@example.com', 'password123')).rejects.toThrow(
      'This account is locked. Please contact an administrator.',
    );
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
    expect(mockJwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'user-2',
        amr: ['pwd'],
      }),
      expect.any(Object),
    );
    expect(result).toEqual({
      access_token: 'jwt-token',
      user: { id: 'user-2', email: 'active@example.com', role: UserRole.ADMIN },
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
    expect(mockJwtService.sign).not.toHaveBeenCalled();
  });

  it('rejects invalid TOTP with LOGIN_2FA_INVALID instead of a fresh challenge', async () => {
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    jest.spyOn(totpUtils, 'verifyTotpCode').mockResolvedValue(false);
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
      await service.login('totp@example.com', 'password123', '000000');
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

    expect(mockJwtService.sign).not.toHaveBeenCalled();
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
    expect(mockJwtService.sign).not.toHaveBeenCalled();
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
    expect(mockJwtService.sign).not.toHaveBeenCalled();
  });

  it('keeps invalid credentials response for non-existing user', async () => {
    mockUsersRepository.findByEmail.mockResolvedValue(null);

    await expect(service.login('missing@example.com', 'password123')).rejects.toThrow(UnauthorizedException);
    await expect(service.login('missing@example.com', 'password123')).rejects.toThrow('Invalid email or password');
    expect(mockUsersService.validatePassword).not.toHaveBeenCalled();
  });

  it('includes token version and jwtid when signing login tokens', async () => {
    process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
    mockUsersRepository.findByEmail.mockResolvedValue({
      id: 'user-2',
      email: 'active@example.com',
      role: UserRole.ADMIN,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 3,
    });
    mockUsersService.validatePassword.mockResolvedValue(true);

    await service.login('active@example.com', 'password123');

    expect(mockJwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ tv: 3 }),
      expect.objectContaining({ jwtid: expect.any(String) }),
    );
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
  });

  it('revokes only the current session by default on logout', async () => {
    const expiresAt = new Date('2026-12-31T00:00:00.000Z');

    await service.logout('user-1', { jti: 'session-1', tokenExpiresAt: expiresAt });

    expect(mockRevokedUserTokensRepository.revoke).toHaveBeenCalledWith('session-1', 'user-1', expiresAt);
    expect(mockUsersRepository.incrementTokenVersion).not.toHaveBeenCalled();
  });

  it('invalidates all sessions when logout requests invalidateAllSessions', async () => {
    mockUsersRepository.incrementTokenVersion.mockResolvedValue(2);

    await service.logout('user-1', { invalidateAllSessions: true, jti: 'session-1' });

    expect(mockUsersRepository.incrementTokenVersion).toHaveBeenCalledWith('user-1');
    expect(mockRevokedUserTokensRepository.revoke).not.toHaveBeenCalled();
  });

  it('invalidates sessions and returns new token on changePassword', async () => {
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

    expect(mockUsersRepository.incrementTokenVersion).toHaveBeenCalledWith('user-1');
    expect(mockJwtService.sign).toHaveBeenCalledWith(expect.objectContaining({ tv: 2 }), expect.any(Object));
    expect(result).toEqual({
      message: 'Password changed successfully.',
      access_token: 'jwt-token',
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
  });

  it('invalidates all sessions via invalidateAllSessions', async () => {
    mockUsersRepository.incrementTokenVersion.mockResolvedValue(1);

    const result = await service.invalidateAllSessions('user-1');

    expect(mockUsersRepository.incrementTokenVersion).toHaveBeenCalledWith('user-1');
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

  describe('opt-in admin claim (ADMIN_CLAIM_TOKEN_SHA256)', () => {
    const token = 'lwc_claim-token-with-plenty-of-entropy-0123456789';
    const hash = createHash('sha256').update(token).digest('hex');

    afterEach(() => {
      delete process.env.ADMIN_CLAIM_TOKEN_SHA256;
    });

    beforeEach(() => {
      mockUsersService.create.mockResolvedValue({
        id: 'admin-1',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
        emailConfirmedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    it('is not required and not checked when unset (unchanged default)', async () => {
      mockUsersRepository.countByTenant.mockResolvedValue(0);

      await expect(service.isAdminClaimRequired()).resolves.toBe(false);
      await expect(service.register('admin@example.com', 'password123')).resolves.toMatchObject({
        user: { role: UserRole.ADMIN },
      });
    });

    it('requires the token for the first account', async () => {
      process.env.ADMIN_CLAIM_TOKEN_SHA256 = hash;
      mockUsersRepository.countByTenant.mockResolvedValue(0);

      await expect(service.isAdminClaimRequired()).resolves.toBe(true);
      await expect(service.register('admin@example.com', 'password123')).rejects.toThrow(ForbiddenException);
      await expect(service.register('admin@example.com', 'password123', 'wrong-token', '1.2.3.4')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockUsersService.create).not.toHaveBeenCalled();

      await expect(service.register('admin@example.com', 'password123', token, '1.2.3.4')).resolves.toMatchObject({
        user: { role: UserRole.ADMIN },
      });
    });

    it('closes registration once the claimed account exists (behaves as DISABLE_SIGNUP)', async () => {
      process.env.ADMIN_CLAIM_TOKEN_SHA256 = hash;
      mockUsersRepository.countByTenant.mockResolvedValue(1);

      await expect(service.isAdminClaimRequired()).resolves.toBe(false);
      await expect(service.adminClaimStatus()).resolves.toEqual({ claimConfigured: true, claimRequired: false });
      await expect(service.register('user@example.com', 'password123', 'anything')).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(service.register('user@example.com', 'password123', token)).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(mockUsersService.create).not.toHaveBeenCalled();
    });

    it('keeps open signup after the first account without the claim (Agenstra / Decabill unchanged)', async () => {
      mockUsersRepository.countByTenant.mockResolvedValue(1);
      mockUsersService.create.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        role: UserRole.USER,
        emailConfirmedAt: null,
      });

      await expect(service.adminClaimStatus()).resolves.toEqual({ claimConfigured: false, claimRequired: false });
      await expect(service.register('user@example.com', 'password123', 'anything')).resolves.toMatchObject({
        user: { role: UserRole.USER },
      });
    });

    it('reports a pending claim', async () => {
      process.env.ADMIN_CLAIM_TOKEN_SHA256 = hash;
      mockUsersRepository.countByTenant.mockResolvedValue(0);

      await expect(service.adminClaimStatus()).resolves.toEqual({ claimConfigured: true, claimRequired: true });
    });

    it('rate-limits failed claims per client', async () => {
      process.env.ADMIN_CLAIM_TOKEN_SHA256 = hash;
      mockUsersRepository.countByTenant.mockResolvedValue(0);

      for (let i = 0; i < 10; i++) {
        await expect(service.register('a@example.com', 'password123', 'wrong', '9.9.9.9')).rejects.toThrow(
          ForbiddenException,
        );
      }

      await expect(service.register('a@example.com', 'password123', token, '9.9.9.9')).rejects.toMatchObject({
        status: 429,
      });
      await expect(service.register('a@example.com', 'password123', token, '8.8.8.8')).resolves.toBeDefined();
    });

    it('fails closed on a malformed hash', async () => {
      process.env.ADMIN_CLAIM_TOKEN_SHA256 = 'not-a-hash';
      mockUsersRepository.countByTenant.mockResolvedValue(0);

      await expect(service.register('admin@example.com', 'password123', token)).rejects.toThrow(ForbiddenException);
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
      expect(mockUsersRepository.incrementTokenVersion).toHaveBeenCalledWith('user-1');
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
      expect(mockUsersRepository.incrementTokenVersion).not.toHaveBeenCalled();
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

      const result = await service.login('twofa@example.com', 'password123', code);

      expect(mockUsersRepository.consumeLogin2faEmailToken).toHaveBeenCalledWith('user-2fa', tokenHash);
      expect(result.access_token).toBe('jwt-token');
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
        await service.login('twofa@example.com', 'password123', code);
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

      expect(mockJwtService.sign).not.toHaveBeenCalled();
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

    it('uses the login rules: authenticator first, then enabled or forced email, none for external (OIDC / SAML) accounts', () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      expect(service.getSecondFactorMethod(baseUser as any)).toBeNull();
      expect(service.getSecondFactorMethod({ ...baseUser, email2faEnabledAt: new Date() } as any)).toBe('email');
      expect(
        service.getSecondFactorMethod({ ...baseUser, totpEnabledAt: new Date(), totpSecret: 'SECRET' } as any),
      ).toBe('totp');

      delete process.env.DISABLE_FORCE_LOGIN_2FA;
      expect(service.getSecondFactorMethod(baseUser as any)).toBe('email');
      expect(
        service.getSecondFactorMethod({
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

      await expect(service.verifySecondFactor(user as any, undefined, appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.required, method: 'totp' }),
      });

      jest.spyOn(totpUtils, 'verifyTotpCode').mockResolvedValue(false);
      await expect(service.verifySecondFactor(user as any, '123456', appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.invalid, method: 'totp' }),
      });

      jest.spyOn(totpUtils, 'verifyTotpCode').mockResolvedValue(true);
      await expect(service.verifySecondFactor(user as any, '123456', appCodes)).resolves.toBeUndefined();
    });

    it('sends an email code when email 2FA applies and no code was given', async () => {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;

      await expect(service.verifySecondFactor({ ...baseUser } as any, undefined, appCodes)).rejects.toMatchObject({
        response: expect.objectContaining({ code: appCodes.required, method: 'email' }),
      });
      expect(mockEmailDispatcher.publishEmail).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'grant@example.com', templateKey: 'login-2fa' }),
      );
    });

    it('passes without a second factor', async () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';

      await expect(service.verifySecondFactor(baseUser as any, undefined, appCodes)).resolves.toBeUndefined();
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

  describe('email login 2FA only with email delivery (opt-in isDeliveryConfigured)', () => {
    const confirmedUser = (extra: Record<string, unknown> = {}) => ({
      id: 'user-smtp',
      email: 'smtp@example.com',
      role: UserRole.ADMIN,
      emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
      lockedAt: null,
      passwordHash: '$2b$12$hash',
      tokenVersion: 0,
      ...extra,
    });
    const withDispatcher = (dispatcher: Record<string, unknown>) =>
      new AuthService(
        mockUsersRepository as any,
        mockRevokedUserTokensRepository as any,
        mockUsersService as any,
        mockJwtService as any,
        mockPersonalAccessTokenService as any,
        dispatcher as any,
      );

    beforeEach(() => {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;
      mockUsersService.validatePassword.mockResolvedValue(true);
      mockUsersRepository.update.mockResolvedValue({});
    });

    afterEach(() => delete process.env.DISABLE_FORCE_LOGIN_2FA);

    it('keeps enforcing for apps whose dispatcher does not opt in (no isDeliveryConfigured)', async () => {
      const warn = jest.spyOn((service as any).logger, 'warn');

      mockUsersRepository.findByEmail.mockResolvedValue(confirmedUser());
      service.onModuleInit();

      expect(service.isEmailLogin2faSuspended()).toBe(false);
      expect(warn).not.toHaveBeenCalled();
      await expect(service.login('smtp@example.com', 'password123')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'LOGIN_2FA_REQUIRED', method: 'email' }),
      });
      expect(mockEmailDispatcher.publishEmail).toHaveBeenCalled();
    });

    it('enforces forced email 2FA when delivery is configured', async () => {
      const opted = withDispatcher({ ...mockEmailDispatcher, isDeliveryConfigured: () => true });
      const warn = jest.spyOn((opted as any).logger, 'warn');

      mockUsersRepository.findByEmail.mockResolvedValue(confirmedUser());
      opted.onModuleInit();

      expect(opted.isEmailLogin2faSuspended()).toBe(false);
      expect(warn).not.toHaveBeenCalled();
      await expect(opted.login('smtp@example.com', 'password123')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'LOGIN_2FA_REQUIRED', method: 'email' }),
      });
      expect(mockEmailDispatcher.publishEmail).toHaveBeenCalled();
    });

    it('does not enforce forced email 2FA without delivery and warns at boot', async () => {
      const opted = withDispatcher({ ...mockEmailDispatcher, isDeliveryConfigured: () => false });
      const warn = jest.spyOn((opted as any).logger, 'warn');

      mockUsersRepository.findByEmail.mockResolvedValue(confirmedUser());
      opted.onModuleInit();

      expect(opted.isEmailLogin2faSuspended()).toBe(true);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('NOT enforced'));
      await expect(opted.login('smtp@example.com', 'password123')).resolves.toEqual(
        expect.objectContaining({ access_token: 'jwt-token' }),
      );
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    });

    it('does not enforce user-enabled email 2FA without delivery, but still enforces TOTP', async () => {
      const opted = withDispatcher({ ...mockEmailDispatcher, isDeliveryConfigured: () => false });

      mockUsersRepository.findByEmail.mockResolvedValue(confirmedUser({ email2faEnabledAt: new Date() }));
      await expect(opted.login('smtp@example.com', 'password123')).resolves.toEqual(
        expect.objectContaining({ access_token: 'jwt-token' }),
      );

      mockUsersRepository.findByEmail.mockResolvedValue(
        confirmedUser({ totpEnabledAt: new Date(), totpSecret: 'secret' }),
      );
      await expect(opted.login('smtp@example.com', 'password123')).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'LOGIN_2FA_REQUIRED', method: 'totp' }),
      });
    });

    it('reports the effective policy in the 2FA status and refuses to enable email 2FA without delivery', async () => {
      const opted = withDispatcher({ ...mockEmailDispatcher, isDeliveryConfigured: () => false });

      mockUsersRepository.findByIdOrThrow.mockResolvedValue(confirmedUser({ email2faEnabledAt: new Date() }));

      await expect(opted.getTwoFactorStatus('user-smtp')).resolves.toEqual({
        forceEnabled: false,
        emailEnabled: true,
        totpEnabled: false,
        method: null,
      });

      mockUsersRepository.findByIdOrThrow.mockResolvedValue(confirmedUser());
      await expect(opted.beginOrConfirmEmail2fa('user-smtp')).rejects.toThrow('Email is not configured');
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    });

    it('is not suspended when forced 2FA is disabled anyway (DISABLE_FORCE_LOGIN_2FA=true)', () => {
      process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
      const opted = withDispatcher({ ...mockEmailDispatcher, isDeliveryConfigured: () => false });
      const warn = jest.spyOn((opted as any).logger, 'warn');

      opted.onModuleInit();

      expect(opted.isEmailLogin2faSuspended()).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    });
  });
});
