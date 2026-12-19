import { UserRole } from '@forepath/identity/backend';
import { ServiceUnavailableException } from '@nestjs/common';

import { AuthService } from './auth.service';

/** Backup codes as a single-use fallback second factor (see `backup-codes.service.ts`). */
describe('AuthService (backup codes)', () => {
  const usersRepository = {
    findByEmail: jest.fn(),
    findByIdOrThrow: jest.fn(),
    update: jest.fn(),
    recordTotpStep: jest.fn(),
  };
  const usersService = { validatePassword: jest.fn() };
  const sessions = { startSession: jest.fn(), invalidateUserSessions: jest.fn(), getSessionStartedAt: jest.fn() };
  const throttle = {
    assertNotLocked: jest.fn(),
    recordFailure: jest.fn(),
    recordSuccess: jest.fn(),
    tryReserveEmail: jest.fn(),
    releaseEmail: jest.fn(),
  };
  const emails = { publishEmail: jest.fn() };
  const webAuthn = {
    countCredentials: jest.fn(),
    isAvailable: jest.fn(),
    createAuthenticationOptions: jest.fn(),
    verifyAuthentication: jest.fn(),
  };
  const backupCodes = { countRemaining: jest.fn(), getState: jest.fn(), consume: jest.fn(), generate: jest.fn() };
  const session = { accessToken: 'jwt', sessionId: 'sid-1' };
  const baseUser = {
    id: 'user-1',
    email: 'codes@example.com',
    role: UserRole.USER,
    passwordHash: 'hash',
    emailConfirmedAt: new Date('2026-01-01T00:00:00.000Z'),
    lockedAt: null,
    totpEnabledAt: null,
    totpSecret: null,
    email2faEnabledAt: null,
  };
  const originalForce = process.env.DISABLE_FORCE_LOGIN_2FA;
  let service: AuthService;

  function withUser(overrides: Record<string, unknown> = {}) {
    const user = { ...baseUser, ...overrides };

    usersRepository.findByEmail.mockResolvedValue(user);
    usersRepository.findByIdOrThrow.mockResolvedValue(user);

    return user;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.DISABLE_FORCE_LOGIN_2FA;
    usersService.validatePassword.mockResolvedValue(true);
    sessions.startSession.mockResolvedValue(session);
    throttle.assertNotLocked.mockResolvedValue(undefined);
    throttle.tryReserveEmail.mockResolvedValue(true);
    emails.publishEmail.mockResolvedValue(undefined);
    webAuthn.countCredentials.mockResolvedValue(0);
    webAuthn.isAvailable.mockReturnValue(true);
    webAuthn.createAuthenticationOptions.mockResolvedValue({ challenge: 'c' });
    backupCodes.countRemaining.mockResolvedValue(8);
    backupCodes.getState.mockResolvedValue({ remaining: 8, generatedAt: new Date('2026-12-01T00:00:00.000Z') });
    backupCodes.generate.mockResolvedValue(['AAAAA-BBBBB']);
    service = new AuthService(
      usersRepository as never,
      { revoke: jest.fn() } as never,
      usersService as never,
      { sign: jest.fn() } as never,
      {} as never,
      sessions as never,
      throttle as never,
      emails as never,
      webAuthn as never,
      backupCodes as never,
    );
  });

  afterAll(() => {
    if (originalForce === undefined) delete process.env.DISABLE_FORCE_LOGIN_2FA;
    else process.env.DISABLE_FORCE_LOGIN_2FA = originalForce;
  });

  it('offers backup codes last, only when a second factor applies and codes are left', async () => {
    expect(
      await service.getSecondFactorMethods(withUser({ totpEnabledAt: new Date(), totpSecret: 'S' }) as never),
    ).toEqual(['totp', 'backup_code']);
    expect(await service.getSecondFactorMethods(withUser() as never)).toEqual(['email', 'backup_code']);

    backupCodes.countRemaining.mockResolvedValue(0);
    expect(await service.getSecondFactorMethods(withUser() as never)).toEqual(['email']);

    backupCodes.countRemaining.mockResolvedValue(5);
    process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
    expect(await service.getSecondFactorMethods(withUser() as never)).toEqual([]);
  });

  it('lets security-key-only accounts sign in with a backup code when WebAuthn is not configured', async () => {
    webAuthn.countCredentials.mockResolvedValue(1);
    webAuthn.isAvailable.mockReturnValue(false);
    expect(await service.getSecondFactorMethods(withUser() as never)).toEqual(['backup_code']);

    backupCodes.countRemaining.mockResolvedValue(0);
    await expect(service.login(baseUser.email, 'pw')).rejects.toThrow(ServiceUnavailableException);
  });

  it('signs in with a backup code (method named or recognized by format) and sends a security email', async () => {
    withUser({ totpEnabledAt: new Date(), totpSecret: 'S' });
    backupCodes.consume.mockResolvedValue(true);
    backupCodes.countRemaining.mockResolvedValueOnce(8).mockResolvedValueOnce(7);

    await expect(service.login(baseUser.email, 'pw', { code: 'abcde-fghjk' })).resolves.toMatchObject({ session });
    expect(backupCodes.consume).toHaveBeenCalledWith('user-1', 'abcde-fghjk');
    expect(emails.publishEmail).toHaveBeenCalledWith({
      eventType: 'user.backup_code_used',
      to: baseUser.email,
      templateKey: 'backup-code-used',
      templateContext: { remaining: 7 },
      userId: 'user-1',
    });
  });

  it('counts a wrong backup code as a second-factor failure', async () => {
    withUser();
    backupCodes.consume.mockResolvedValue(false);

    await expect(
      service.login(baseUser.email, 'pw', { method: 'backup_code', code: 'ABCDE-FGHJK' }),
    ).rejects.toMatchObject({ response: { code: 'LOGIN_2FA_INVALID', method: 'backup_code' } });
    expect(throttle.recordFailure).toHaveBeenCalledWith('user-1', 'second_factor');
    expect(emails.publishEmail).not.toHaveBeenCalled();
  });

  it('offers the backup code when the email code quota is used up (no dead end)', async () => {
    withUser();
    throttle.tryReserveEmail.mockResolvedValue(false);

    await expect(service.login(baseUser.email, 'pw')).rejects.toMatchObject({
      status: 401,
      response: { code: 'LOGIN_2FA_REQUIRED', method: 'backup_code', methods: ['email', 'backup_code'] },
    });

    backupCodes.countRemaining.mockResolvedValue(0);
    await expect(service.login(baseUser.email, 'pw')).rejects.toMatchObject({ status: 429 });
  });

  it('does not treat a 6-character code as a backup code', async () => {
    withUser();

    await expect(service.login(baseUser.email, 'pw', { method: 'backup_code', code: 'ABC123' })).rejects.toMatchObject({
      response: { code: 'LOGIN_2FA_INVALID' },
    });
    expect(backupCodes.consume).toHaveBeenCalledWith('user-1', 'ABC123');
  });

  describe('generate', () => {
    it('creates the first batch right after sign-in without further proof (no email)', async () => {
      withUser();
      backupCodes.getState.mockResolvedValue({ remaining: 0, generatedAt: null });
      sessions.getSessionStartedAt.mockResolvedValue(new Date(Date.now() - 60_000));

      await expect(service.generateBackupCodes({ id: 'user-1', sid: 'sid-1' }, {})).resolves.toMatchObject({
        codes: ['AAAAA-BBBBB'],
        remaining: 1,
      });
      expect(usersService.validatePassword).not.toHaveBeenCalled();
      expect(emails.publishEmail).not.toHaveBeenCalled();
    });

    it('needs the password for a first batch in an older session', async () => {
      withUser();
      backupCodes.getState.mockResolvedValue({ remaining: 0, generatedAt: null });
      sessions.getSessionStartedAt.mockResolvedValue(new Date(Date.now() - 60 * 60_000));

      await expect(service.generateBackupCodes({ id: 'user-1', sid: 'sid-1' }, {})).rejects.toMatchObject({
        response: { code: 'STEP_UP_REQUIRED' },
      });
      expect(backupCodes.generate).not.toHaveBeenCalled();
    });

    it('rotates only with password and a current second factor, then sends a security email', async () => {
      withUser({ totpEnabledAt: new Date(), totpSecret: 'S' });
      sessions.getSessionStartedAt.mockResolvedValue(new Date());

      await expect(
        service.generateBackupCodes({ id: 'user-1', sid: 'sid-1' }, { currentPassword: 'pw' }),
      ).rejects.toMatchObject({ response: { code: 'STEP_UP_2FA_REQUIRED', methods: ['totp', 'backup_code'] } });
      expect(backupCodes.generate).not.toHaveBeenCalled();

      backupCodes.consume.mockResolvedValue(true);
      await service.generateBackupCodes(
        { id: 'user-1', sid: 'sid-1' },
        { currentPassword: 'pw', method: 'backup_code', code: 'ABCDE-FGHJK' },
      );
      expect(backupCodes.generate).toHaveBeenCalledWith('user-1');
      expect(emails.publishEmail).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'user.backup_codes_rotated', templateKey: 'backup-codes-rotated' }),
      );
    });

    it('is not available to external accounts', async () => {
      withUser({ passwordHash: undefined });

      await expect(service.generateBackupCodes({ id: 'user-1' }, {})).rejects.toThrow(/external authentication/);
    });
  });

  it('reports the backup code state and the first-sign-in offer in the 2FA status', async () => {
    withUser();
    backupCodes.getState.mockResolvedValue({ remaining: 0, generatedAt: null });

    await expect(service.getTwoFactorStatus('user-1')).resolves.toMatchObject({
      backupCodesRemaining: 0,
      backupCodesGeneratedAt: null,
      backupCodesSetupRequired: true,
    });

    process.env.DISABLE_FORCE_LOGIN_2FA = 'true';
    await expect(service.getTwoFactorStatus('user-1')).resolves.toMatchObject({ backupCodesSetupRequired: false });
  });
});
