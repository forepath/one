import { UserRole } from '@forepath/identity/backend';
import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import * as totpUtils from '../utils/totp.utils';

import { AuthService } from './auth.service';

/** WebAuthn as a second factor next to TOTP and email codes (see `auth.service.spec.ts` for the existing rules). */
describe('AuthService (WebAuthn second factor)', () => {
  const mockUsersRepository = {
    findByEmail: jest.fn(),
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    recordTotpStep: jest.fn(),
    consumeLogin2faEmailToken: jest.fn(),
    incrementTokenVersion: jest.fn(),
  };
  const mockUsersService = { validatePassword: jest.fn() };
  const mockUserSessionService = {
    startSession: jest.fn(),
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
  const mockEmailDispatcher = { publishEmail: jest.fn() };
  const mockRevokedUserTokensRepository = { revoke: jest.fn() };
  const mockWebAuthn = {
    countCredentials: jest.fn(),
    isAvailable: jest.fn(),
    createAuthenticationOptions: jest.fn(),
    verifyAuthentication: jest.fn(),
    createRegistrationOptions: jest.fn(),
    registerCredential: jest.fn(),
    listCredentials: jest.fn(),
    renameCredential: jest.fn(),
    findCredential: jest.fn(),
    removeCredential: jest.fn(),
  };
  const session = { accessToken: 'jwt', sessionId: 'sid-1' };
  const requestOptions = { challenge: 'challenge-1', allowCredentials: [{ id: 'cred-1' }] };
  const assertion = {
    id: 'cred-1',
    rawId: 'cred-1',
    type: 'public-key',
    response: { clientDataJSON: 'e30', authenticatorData: 'AA', signature: 'AA' },
    clientExtensionResults: {},
  } as never;
  const baseUser = {
    id: 'user-1',
    email: 'key@example.com',
    role: UserRole.USER,
    passwordHash: 'hash',
    emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
    lockedAt: null,
    totpEnabledAt: null,
    totpSecret: null,
    totpLastUsedStep: null,
    email2faEnabledAt: null,
  };
  const originalForce = process.env.DISABLE_FORCE_LOGIN_2FA;
  const originalMethod = process.env.AUTHENTICATION_METHOD;
  let service: AuthService;

  function withUser(overrides: Record<string, unknown> = {}) {
    const user = { ...baseUser, ...overrides };

    mockUsersRepository.findByEmail.mockResolvedValue(user);
    mockUsersRepository.findByIdOrThrow.mockResolvedValue(user);

    return user;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    mockUsersService.validatePassword.mockResolvedValue(true);
    mockUserSessionService.startSession.mockResolvedValue(session);
    mockUserSessionService.invalidateUserSessions.mockResolvedValue(1);
    mockThrottle.assertNotLocked.mockResolvedValue(undefined);
    mockThrottle.recordFailure.mockResolvedValue(undefined);
    mockThrottle.recordSuccess.mockResolvedValue(undefined);
    mockThrottle.tryReserveEmail.mockResolvedValue(true);
    mockEmailDispatcher.publishEmail.mockResolvedValue(undefined);
    mockUsersRepository.recordTotpStep.mockResolvedValue(true);
    mockWebAuthn.countCredentials.mockResolvedValue(1);
    mockWebAuthn.isAvailable.mockReturnValue(true);
    mockWebAuthn.createAuthenticationOptions.mockResolvedValue(requestOptions);
    mockWebAuthn.verifyAuthentication.mockResolvedValue(true);
    service = new AuthService(
      mockUsersRepository as never,
      mockRevokedUserTokensRepository as never,
      mockUsersService as never,
      { sign: jest.fn() } as never,
      {} as never,
      mockUserSessionService as never,
      mockThrottle as never,
      mockEmailDispatcher as never,
      mockWebAuthn as never,
    );
  });

  afterAll(() => {
    if (originalForce === undefined) {
      delete process.env.DISABLE_FORCE_LOGIN_2FA;
    } else {
      process.env.DISABLE_FORCE_LOGIN_2FA = originalForce;
    }

    if (originalMethod === undefined) {
      delete process.env.AUTHENTICATION_METHOD;
    } else {
      process.env.AUTHENTICATION_METHOD = originalMethod;
    }
  });

  describe('offered methods', () => {
    it('offers WebAuthn before TOTP and never email once a strong factor exists (even when forced)', async () => {
      const user = withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });

      expect(await service.getSecondFactorMethods(user as never)).toEqual(['webauthn', 'totp']);
      mockWebAuthn.countCredentials.mockResolvedValue(0);
      expect(await service.getSecondFactorMethods(user as never)).toEqual(['totp']);
    });

    it('falls back to TOTP when WebAuthn is enrolled but not configured', async () => {
      const user = withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });

      mockWebAuthn.isAvailable.mockReturnValue(false);
      expect(await service.getSecondFactorMethods(user as never)).toEqual(['totp']);
    });

    it('fails closed for a WebAuthn-only account when WebAuthn is not configured (no email fallback)', async () => {
      withUser();
      mockWebAuthn.isAvailable.mockReturnValue(false);

      await expect(service.login(baseUser.email, 'password123')).rejects.toThrow(ServiceUnavailableException);
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
      expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
      expect((await service.getTwoFactorStatus(baseUser.id)).methods).toEqual(['webauthn']);
    });

    it('has no local second factor for external accounts', async () => {
      const user = withUser({ passwordHash: undefined, externalProvider: 'oidc', externalSubject: 'sub' });

      expect(await service.getSecondFactorMethods(user as never)).toEqual([]);
      expect(mockWebAuthn.countCredentials).not.toHaveBeenCalled();
    });

    it('reports the WebAuthn state in the 2FA status', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });
      mockWebAuthn.countCredentials.mockResolvedValue(2);

      await expect(service.getTwoFactorStatus(baseUser.id)).resolves.toEqual({
        forceEnabled: true,
        emailEnabled: false,
        totpEnabled: true,
        webauthnEnabled: true,
        webauthnAvailable: true,
        webauthnCredentialCount: 2,
        backupCodesRemaining: 0,
        backupCodesGeneratedAt: null,
        backupCodesSetupRequired: false,
        methods: ['webauthn', 'totp'],
        method: 'webauthn',
      });
    });
  });

  describe('login', () => {
    it('asks for the second factor with the offered methods and WebAuthn request options (no email sent)', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });

      await expect(service.login(baseUser.email, 'password123')).rejects.toMatchObject({
        status: 401,
        response: {
          code: 'LOGIN_2FA_REQUIRED',
          method: 'webauthn',
          methods: ['webauthn', 'totp'],
          webauthn: requestOptions,
        },
      });
      expect(mockWebAuthn.createAuthenticationOptions).toHaveBeenCalledWith(
        expect.objectContaining({ id: baseUser.id }),
        'login',
      );
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    });

    it('never issues WebAuthn options before the password is verified', async () => {
      withUser();
      mockUsersService.validatePassword.mockResolvedValue(false);

      await expect(service.login(baseUser.email, 'wrong')).rejects.toThrow('Invalid email or password');
      expect(mockWebAuthn.createAuthenticationOptions).not.toHaveBeenCalled();
      expect(mockWebAuthn.countCredentials).not.toHaveBeenCalled();
    });

    it('signs in with a valid assertion bound to the login purpose', async () => {
      withUser();

      await expect(service.login(baseUser.email, 'password123', { webauthn: assertion })).resolves.toMatchObject({
        session,
      });
      expect(mockWebAuthn.verifyAuthentication).toHaveBeenCalledWith(
        expect.objectContaining({ id: baseUser.id }),
        assertion,
        'login',
      );
      expect(mockThrottle.recordSuccess).toHaveBeenCalledWith(baseUser.id, 'second_factor');
    });

    it('rejects an invalid assertion, counts the failure and answers with fresh options', async () => {
      withUser();
      mockWebAuthn.verifyAuthentication.mockResolvedValue(false);

      await expect(service.login(baseUser.email, 'password123', { webauthn: assertion })).rejects.toMatchObject({
        status: 401,
        response: { code: 'LOGIN_2FA_INVALID', method: 'webauthn', methods: ['webauthn'], webauthn: requestOptions },
      });
      expect(mockThrottle.recordFailure).toHaveBeenCalledWith(baseUser.id, 'second_factor');
      expect(mockUserSessionService.startSession).not.toHaveBeenCalled();
    });

    it('does not check an assertion while the second factor is locked', async () => {
      withUser();
      mockThrottle.assertNotLocked.mockRejectedValue(Object.assign(new Error('locked'), { status: 429 }));

      await expect(service.login(baseUser.email, 'password123', { webauthn: assertion })).rejects.toMatchObject({
        status: 429,
      });
      expect(mockWebAuthn.verifyAuthentication).not.toHaveBeenCalled();
    });

    it('lets the user switch to the authenticator app', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });
      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(4321);

      await expect(
        service.login(baseUser.email, 'password123', { method: 'totp', code: '123456' }),
      ).resolves.toMatchObject({ session });
      expect(mockWebAuthn.verifyAuthentication).not.toHaveBeenCalled();
    });

    it('accepts a bare code as TOTP when an authenticator app is enrolled (existing clients)', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });
      jest.spyOn(totpUtils, 'matchTotpCodeStep').mockReturnValue(4321);

      await expect(service.login(baseUser.email, 'password123', { code: '123456' })).resolves.toMatchObject({
        session,
      });
    });

    it('does not accept a code for a WebAuthn-only account', async () => {
      withUser();

      await expect(service.login(baseUser.email, 'password123', { code: '123456' })).rejects.toMatchObject({
        response: { code: 'LOGIN_2FA_REQUIRED', method: 'webauthn', methods: ['webauthn'] },
      });
      expect(mockUsersRepository.consumeLogin2faEmailToken).not.toHaveBeenCalled();
    });

    it('does not offer email to accounts with a strong factor, even when requested', async () => {
      withUser();

      await expect(
        service.login(baseUser.email, 'password123', { method: 'email', code: 'ABC123' }),
      ).rejects.toMatchObject({ response: { code: 'LOGIN_2FA_REQUIRED', methods: ['webauthn'] } });
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
      expect(mockUsersRepository.consumeLogin2faEmailToken).not.toHaveBeenCalled();
    });

    it('does not accept an assertion for TOTP', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });

      await expect(
        service.login(baseUser.email, 'password123', { method: 'totp', webauthn: assertion }),
      ).rejects.toMatchObject({ response: { code: 'LOGIN_2FA_REQUIRED', method: 'totp' } });
      expect(mockWebAuthn.verifyAuthentication).not.toHaveBeenCalled();
    });
  });

  describe('step-up and app authorization', () => {
    it('binds step-up assertions to the step-up purpose', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      withUser();

      await expect(
        service.assertStepUp({ id: baseUser.id }, { currentPassword: 'password123', webauthn: assertion }),
      ).resolves.toBeUndefined();
      expect(mockWebAuthn.verifyAuthentication).toHaveBeenCalledWith(expect.anything(), assertion, 'step_up');
    });

    it('answers STEP_UP_2FA_REQUIRED with WebAuthn options for step-ups without proof', async () => {
      process.env.AUTHENTICATION_METHOD = 'users';
      withUser();

      await expect(service.assertStepUp({ id: baseUser.id }, { currentPassword: 'password123' })).rejects.toMatchObject(
        { response: { code: 'STEP_UP_2FA_REQUIRED', method: 'webauthn', webauthn: requestOptions } },
      );
      expect(mockWebAuthn.createAuthenticationOptions).toHaveBeenCalledWith(expect.anything(), 'step_up');
    });

    it('binds app authorization assertions to their purpose', async () => {
      const user = withUser();
      const codes = { required: 'APP_REQUIRED', invalid: 'APP_INVALID' };

      await service.verifySecondFactor(user as never, { webauthn: assertion }, codes, 'app_authorize');
      expect(mockWebAuthn.verifyAuthentication).toHaveBeenCalledWith(expect.anything(), assertion, 'app_authorize');
    });
  });

  describe('credential management', () => {
    it('starts a registration for email-only accounts with the password alone', async () => {
      withUser();
      mockWebAuthn.countCredentials.mockResolvedValue(0);
      mockWebAuthn.createRegistrationOptions.mockResolvedValue({ challenge: 'reg' });

      await expect(service.beginWebAuthnRegistration(baseUser.id, 'password123', {})).resolves.toEqual({
        challenge: 'reg',
      });
      expect(mockEmailDispatcher.publishEmail).not.toHaveBeenCalled();
    });

    it('requires the current password to start a registration', async () => {
      withUser();
      mockWebAuthn.countCredentials.mockResolvedValue(0);
      mockUsersService.validatePassword.mockResolvedValue(false);

      await expect(service.beginWebAuthnRegistration(baseUser.id, 'wrong', {})).rejects.toThrow(
        'Current password is incorrect',
      );
      expect(mockWebAuthn.createRegistrationOptions).not.toHaveBeenCalled();
    });

    it('requires a current strong second factor before another credential can be added', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'SECRET' });

      await expect(service.beginWebAuthnRegistration(baseUser.id, 'password123', {})).rejects.toMatchObject({
        response: { code: 'STEP_UP_2FA_REQUIRED', methods: ['webauthn', 'totp'] },
      });
      expect(mockWebAuthn.createRegistrationOptions).not.toHaveBeenCalled();

      mockWebAuthn.createRegistrationOptions.mockResolvedValue({ challenge: 'reg' });
      await expect(
        service.beginWebAuthnRegistration(baseUser.id, 'password123', { webauthn: assertion }),
      ).resolves.toEqual({ challenge: 'reg' });
    });

    it('stores a registered credential under a normalized name and re-issues the session', async () => {
      withUser();
      mockWebAuthn.registerCredential.mockResolvedValue({
        id: 'c1',
        name: 'My key',
        deviceType: 'singleDevice',
        backedUp: false,
        transports: ['usb'],
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
        lastUsedAt: null,
      });

      const result = await service.completeWebAuthnRegistration(baseUser.id, '  My   key ', {} as never);

      expect(mockWebAuthn.registerCredential).toHaveBeenCalledWith(expect.anything(), 'My key', {});
      expect(result.credential).toEqual({
        id: 'c1',
        name: 'My key',
        deviceType: 'singleDevice',
        backedUp: false,
        transports: ['usb'],
        createdAt: '2026-12-10T00:00:00.000Z',
        lastUsedAt: null,
      });
      expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith(
        baseUser.id,
        'interactive',
        'second_factor_changed',
      );
      expect(result.session).toBe(session);
    });

    it('rejects blank credential names', async () => {
      withUser();

      await expect(service.completeWebAuthnRegistration(baseUser.id, '   ', {} as never)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockWebAuthn.registerCredential).not.toHaveBeenCalled();
    });

    it('answers 404 when renaming a credential of someone else', async () => {
      mockWebAuthn.renameCredential.mockResolvedValue(null);

      await expect(service.renameWebAuthnCredential(baseUser.id, 'other', 'Name')).rejects.toThrow(NotFoundException);
    });

    it('removes a credential only with password and a current second factor', async () => {
      withUser();
      mockWebAuthn.findCredential.mockResolvedValue({ id: 'c1' });
      mockWebAuthn.removeCredential.mockResolvedValue(true);

      await expect(service.removeWebAuthnCredential(baseUser.id, 'c1', 'password123', {})).rejects.toMatchObject({
        response: { code: 'STEP_UP_2FA_REQUIRED' },
      });
      expect(mockWebAuthn.removeCredential).not.toHaveBeenCalled();

      await expect(
        service.removeWebAuthnCredential(baseUser.id, 'c1', 'password123', { webauthn: assertion }),
      ).resolves.toMatchObject({ message: 'Security key removed.', session });
      expect(mockWebAuthn.removeCredential).toHaveBeenCalledWith(baseUser.id, 'c1');
      expect(mockUserSessionService.invalidateUserSessions).toHaveBeenCalledWith(
        baseUser.id,
        'interactive',
        'second_factor_changed',
      );
    });

    it('answers 404 before any check for unknown credentials', async () => {
      withUser();
      mockWebAuthn.findCredential.mockResolvedValue(null);

      await expect(service.removeWebAuthnCredential(baseUser.id, 'nope', 'password123', {})).rejects.toThrow(
        NotFoundException,
      );
      expect(mockUsersService.validatePassword).not.toHaveBeenCalled();
    });

    it('is unavailable without the WebAuthn service', async () => {
      const minimal = new AuthService(
        mockUsersRepository as never,
        mockRevokedUserTokensRepository as never,
        mockUsersService as never,
        { sign: jest.fn() } as never,
        {} as never,
        mockUserSessionService as never,
        mockThrottle as never,
        mockEmailDispatcher as never,
      );

      await expect(minimal.listWebAuthnCredentials(baseUser.id)).rejects.toThrow(ServiceUnavailableException);
    });
  });
});
