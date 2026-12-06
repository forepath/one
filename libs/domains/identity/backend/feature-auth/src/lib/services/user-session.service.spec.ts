import { createHash } from 'node:crypto';

import { UserRole } from '@forepath/identity/backend';
import { UnauthorizedException } from '@nestjs/common';

import { REFRESH_TOKEN_REUSE_GRACE_MS } from '../utils/session-config.util';

import { REFRESH_TOKEN_PREFIX, UserSessionService } from './user-session.service';

const sha256 = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
const validToken = `${REFRESH_TOKEN_PREFIX}${'a'.repeat(43)}`;

describe('UserSessionService', () => {
  const originalMethod = process.env.AUTHENTICATION_METHOD;
  const sessions = {
    create: jest.fn(),
    findById: jest.fn(),
    findByTokenHash: jest.fn(),
    findByPreviousTokenHash: jest.fn(),
    rotate: jest.fn(),
    touch: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
    deleteExpired: jest.fn(),
  };
  const usersRepository = { findById: jest.fn(), incrementTokenVersion: jest.fn() };
  const jwtService = { sign: jest.fn().mockReturnValue('access.jwt') };
  const patRepository = { revokeAllForUser: jest.fn() };
  const appsRepository = { deleteSessionsForUser: jest.fn() };
  const user = {
    id: 'user-1',
    email: 'user@example.com',
    role: UserRole.USER,
    tenantId: 'default',
    tokenVersion: 2,
    passwordHash: '$2b$12$hash',
    emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
    lockedAt: null,
  };
  let service: UserSessionService;

  function sessionRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'sid-1',
      userId: 'user-1',
      tenantId: 'default',
      tokenHash: sha256(validToken),
      previousTokenHash: null,
      rotatedAt: null,
      amr: 'pwd',
      tokenVersion: 2,
      lastUsedAt: new Date(),
      idleExpiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 3_600_000),
      revokedAt: null,
      createdAt: new Date(Date.now() - 1000),
      ...overrides,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.AUTHENTICATION_METHOD = 'users';
    sessions.create.mockImplementation(async (data) => ({ id: 'sid-1', createdAt: new Date(), ...data }));
    sessions.deleteExpired.mockResolvedValue(undefined);
    sessions.rotate.mockResolvedValue(true);
    sessions.revoke.mockResolvedValue(true);
    sessions.revokeAllForUser.mockResolvedValue(1);
    usersRepository.findById.mockResolvedValue(user);
    usersRepository.incrementTokenVersion.mockResolvedValue(3);
    service = new UserSessionService(
      sessions as never,
      usersRepository as never,
      jwtService as never,
      patRepository as never,
      appsRepository as never,
    );
  });

  afterAll(() => {
    if (originalMethod === undefined) {
      delete process.env.AUTHENTICATION_METHOD;
    } else {
      process.env.AUTHENTICATION_METHOD = originalMethod;
    }
  });

  describe('startSession', () => {
    it('stores only the token hash and issues a 15-minute access token bound to the session', async () => {
      const tokens = await service.startSession(user as never, 'pwd');

      expect(tokens.refreshToken).toMatch(/^fp_rs_[A-Za-z0-9_-]{43}$/);
      expect(sessions.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          tenantId: 'default',
          tokenHash: sha256(tokens.refreshToken as string),
          amr: 'pwd',
          tokenVersion: 2,
        }),
      );
      expect(jwtService.sign).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 'user-1', amr: ['pwd'], tv: 2, sid: 'sid-1' }),
        expect.objectContaining({ expiresIn: 900, jwtid: expect.any(String) }),
      );
      expect(tokens).toMatchObject({ accessToken: 'access.jwt', expiresIn: 900, sessionId: 'sid-1' });
      expect(tokens.refreshExpiresIn).toBeGreaterThan(29 * 24 * 3600);
      expect(service.verifyCsrfToken('sid-1', tokens.csrfToken)).toBe(true);
      expect(service.verifyCsrfToken('sid-2', tokens.csrfToken)).toBe(false);
    });

    it('caps the idle expiry at the absolute expiry', async () => {
      process.env.SESSION_IDLE_TTL = '90d';
      process.env.SESSION_ABSOLUTE_TTL = '1d';

      try {
        await service.startSession(user as never, 'pwd');

        const created = sessions.create.mock.calls[0][0];

        expect(created.idleExpiresAt.getTime()).toBeLessThanOrEqual(created.absoluteExpiresAt.getTime());
      } finally {
        delete process.env.SESSION_IDLE_TTL;
        delete process.env.SESSION_ABSOLUTE_TTL;
      }
    });
  });

  describe('refresh', () => {
    const expectInvalid = async (promise: Promise<unknown>) => {
      await expect(promise).rejects.toBeInstanceOf(UnauthorizedException);
      await promise.catch((error: UnauthorizedException) =>
        expect(error.getResponse()).toEqual(expect.objectContaining({ code: 'SESSION_REFRESH_INVALID' })),
      );
    };

    it('rejects malformed tokens without a lookup', async () => {
      await expectInvalid(service.refresh('not-a-token'));
      await expectInvalid(service.refresh(undefined));
      expect(sessions.findByTokenHash).not.toHaveBeenCalled();
    });

    it('rotates the current token (compare-and-set) and issues new tokens', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow());

      const { tokens, user: refreshedUser } = await service.refresh(validToken);

      expect(sessions.findByTokenHash).toHaveBeenCalledWith(sha256(validToken));
      expect(sessions.rotate).toHaveBeenCalledWith(
        'sid-1',
        sha256(validToken),
        sha256(tokens.refreshToken as string),
        expect.any(Date),
        expect.any(Date),
      );
      expect(tokens.refreshToken).not.toBe(validToken);
      expect(refreshedUser.id).toBe('user-1');
    });

    it('runs the CSRF check with the session id before rotating', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow());

      const assertCsrf = jest.fn(() => {
        throw new Error('csrf');
      });

      await expect(service.refresh(validToken, { assertCsrf })).rejects.toThrow('csrf');
      expect(assertCsrf).toHaveBeenCalledWith('sid-1');
      expect(sessions.rotate).not.toHaveBeenCalled();
    });

    it('rejects revoked sessions', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow({ revokedAt: new Date() }));

      await expectInvalid(service.refresh(validToken));
      expect(sessions.rotate).not.toHaveBeenCalled();
    });

    it('revokes and rejects idle-expired sessions', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow({ idleExpiresAt: new Date(Date.now() - 1) }));

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'expired');
    });

    it('revokes the session when the token version changed', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow({ tokenVersion: 1 }));

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'account_invalid');
    });

    it('revokes the session when the account is locked', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow());
      usersRepository.findById.mockResolvedValue({ ...user, lockedAt: new Date() });

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'account_invalid');
    });

    it('revokes password sessions after switching to SAML', async () => {
      process.env.AUTHENTICATION_METHOD = 'saml';
      sessions.findByTokenHash.mockResolvedValue(sessionRow());

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'account_invalid');
    });

    it('issues an access token only for the previous token within the grace window', async () => {
      sessions.findByTokenHash.mockResolvedValue(null);
      sessions.findByPreviousTokenHash.mockResolvedValue(
        sessionRow({ tokenHash: 'other', previousTokenHash: sha256(validToken), rotatedAt: new Date() }),
      );

      const { tokens } = await service.refresh(validToken);

      expect(tokens.accessToken).toBe('access.jwt');
      expect(tokens.refreshToken).toBeUndefined();
      expect(sessions.rotate).not.toHaveBeenCalled();
      expect(sessions.revoke).not.toHaveBeenCalled();
    });

    it('treats the previous token after the grace window as reuse and revokes the session', async () => {
      sessions.findByTokenHash.mockResolvedValue(null);
      sessions.findByPreviousTokenHash.mockResolvedValue(
        sessionRow({
          tokenHash: 'other',
          previousTokenHash: sha256(validToken),
          rotatedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1000),
        }),
      );

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'reuse');
      await expect(service.isSessionActive('sid-1', 'user-1')).resolves.toBe(false);
    });

    it('rejects unknown tokens without touching any session', async () => {
      sessions.findByTokenHash.mockResolvedValue(null);
      sessions.findByPreviousTokenHash.mockResolvedValue(null);

      await expectInvalid(service.refresh(validToken));
      expect(sessions.revoke).not.toHaveBeenCalled();
    });

    it('answers a lost rotation race like the grace window (access token only)', async () => {
      sessions.findByTokenHash.mockResolvedValue(sessionRow());
      sessions.rotate.mockResolvedValue(false);
      sessions.findById.mockResolvedValue(
        sessionRow({ tokenHash: 'winner', previousTokenHash: sha256(validToken), rotatedAt: new Date() }),
      );

      const { tokens } = await service.refresh(validToken);

      expect(tokens.refreshToken).toBeUndefined();
    });
  });

  describe('session state', () => {
    it('caches lookups and applies local revocations immediately', async () => {
      sessions.findById.mockResolvedValue(sessionRow());

      await expect(service.isSessionActive('sid-1', 'user-1')).resolves.toBe(true);
      await expect(service.isSessionActive('sid-1', 'user-1')).resolves.toBe(true);
      expect(sessions.findById).toHaveBeenCalledTimes(1);

      await service.revokeSession('sid-1', 'logout');

      expect(sessions.revoke).toHaveBeenCalledWith('sid-1', 'logout');
      await expect(service.isSessionActive('sid-1', 'user-1')).resolves.toBe(false);
      await expect(service.assertSessionActive('sid-1', 'user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('rejects sessions of another user and unknown sessions', async () => {
      sessions.findById.mockResolvedValueOnce(sessionRow()).mockResolvedValueOnce(null);

      await expect(service.isSessionActive('sid-1', 'user-2')).resolves.toBe(false);
      await expect(service.isSessionActive('sid-x', 'user-1')).resolves.toBe(false);
    });

    it('returns the sign-in time for step-up checks', async () => {
      const createdAt = new Date(Date.now() - 5000);

      sessions.findById.mockResolvedValue(sessionRow({ createdAt }));

      await expect(service.getSessionStartedAt('sid-1', 'user-1')).resolves.toEqual(createdAt);
      await expect(service.getSessionStartedAt('sid-1', 'user-2')).resolves.toBeNull();
    });
  });

  describe('invalidateUserSessions', () => {
    beforeEach(async () => {
      sessions.findById.mockResolvedValue(sessionRow());
      await service.isSessionActive('sid-1', 'user-1');
    });

    it('interactive: bumps the token version and revokes refresh sessions only', async () => {
      await expect(service.invalidateUserSessions('user-1', 'interactive', 'second_factor_changed')).resolves.toBe(3);

      expect(usersRepository.incrementTokenVersion).toHaveBeenCalledWith('user-1');
      expect(sessions.revokeAllForUser).toHaveBeenCalledWith('user-1', 'second_factor_changed');
      expect(appsRepository.deleteSessionsForUser).not.toHaveBeenCalled();
      expect(patRepository.revokeAllForUser).not.toHaveBeenCalled();
      await expect(service.isSessionActive('sid-1', 'user-1')).resolves.toBe(false);
    });

    it('credentials: also ends app sessions but keeps PATs', async () => {
      await service.invalidateUserSessions('user-1', 'credentials', 'password_changed');

      expect(appsRepository.deleteSessionsForUser).toHaveBeenCalledWith('user-1');
      expect(patRepository.revokeAllForUser).not.toHaveBeenCalled();
    });

    it('all: also revokes personal access tokens', async () => {
      await service.invalidateUserSessions('user-1', 'all', 'logout_all');

      expect(appsRepository.deleteSessionsForUser).toHaveBeenCalledWith('user-1');
      expect(patRepository.revokeAllForUser).toHaveBeenCalledWith('user-1', expect.any(Date));
    });
  });
});
