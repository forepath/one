import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import * as simpleWebAuthn from '@simplewebauthn/server';

import { readWebAuthnChallenge, WEBAUTHN_MAX_CREDENTIALS_PER_USER, WebAuthnService } from './webauthn.service';

jest.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: jest.fn(),
  generateAuthenticationOptions: jest.fn(),
  verifyRegistrationResponse: jest.fn(),
  verifyAuthenticationResponse: jest.fn(),
}));

const lib = simpleWebAuthn as jest.Mocked<typeof simpleWebAuthn>;

function clientData(challenge: string): string {
  return Buffer.from(
    JSON.stringify({ type: 'webauthn.get', challenge, origin: 'https://console.example.com' }),
  ).toString('base64url');
}

describe('readWebAuthnChallenge', () => {
  it('reads the challenge of clientDataJSON and rejects malformed input', () => {
    expect(readWebAuthnChallenge(clientData('abc'))).toBe('abc');
    expect(readWebAuthnChallenge('not-json')).toBeNull();
    expect(readWebAuthnChallenge(Buffer.from('{"challenge":5}').toString('base64url'))).toBeNull();
    expect(readWebAuthnChallenge(undefined)).toBeNull();
    expect(readWebAuthnChallenge('')).toBeNull();
  });
});

describe('WebAuthnService', () => {
  const env = { ...process.env };
  const credentials = {
    listForUser: jest.fn(),
    countForUser: jest.fn(),
    countByUserIds: jest.fn(),
    findForUser: jest.fn(),
    findByCredentialIdForUser: jest.fn(),
    existsByCredentialId: jest.fn(),
    create: jest.fn(),
    rename: jest.fn(),
    recordUse: jest.fn(),
    removeForUser: jest.fn(),
    removeAllForUser: jest.fn(),
  };
  const states = { save: jest.fn(), consume: jest.fn() };
  const usersRepository = { update: jest.fn() };
  const user = { id: 'user-1', email: 'key@example.com', webauthnUserHandle: null } as never as {
    id: string;
    email: string;
    webauthnUserHandle: string | null;
  };
  const stored = {
    id: 'row-1',
    userId: 'user-1',
    credentialId: 'cred-1',
    publicKey: Buffer.from([1, 2, 3]),
    signCount: '5',
    transports: ['usb'],
  };
  const assertion = {
    id: 'cred-1',
    rawId: 'cred-1',
    type: 'public-key' as const,
    response: { clientDataJSON: clientData('challenge-1'), authenticatorData: 'AA', signature: 'AA' },
    clientExtensionResults: {},
  };
  let service: WebAuthnService;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...env, NODE_ENV: 'production', CORS_ORIGIN: 'https://console.example.com', PRODUCT_NAME: 'Acme' };
    delete process.env.WEBAUTHN_RP_ID;
    delete process.env.WEBAUTHN_ORIGINS;
    user.webauthnUserHandle = null;
    credentials.listForUser.mockResolvedValue([stored]);
    credentials.countForUser.mockResolvedValue(1);
    credentials.findByCredentialIdForUser.mockResolvedValue(stored);
    credentials.recordUse.mockResolvedValue(true);
    credentials.existsByCredentialId.mockResolvedValue(false);
    credentials.create.mockImplementation(async (data) => ({ id: 'new', ...data }));
    states.save.mockResolvedValue(undefined);
    states.consume.mockResolvedValue({ userId: 'user-1', value: 'login' });
    lib.verifyAuthenticationResponse.mockResolvedValue({
      verified: true,
      authenticationInfo: { newCounter: 6 },
    } as never);
    service = new WebAuthnService(credentials as never, states as never, usersRepository as never);
  });

  afterAll(() => {
    process.env = env;
  });

  describe('assertions', () => {
    it('issues request options for the user credentials and stores the challenge for user and purpose', async () => {
      lib.generateAuthenticationOptions.mockResolvedValue({ challenge: 'challenge-1' } as never);

      await expect(service.createAuthenticationOptions(user as never, 'step_up')).resolves.toEqual({
        challenge: 'challenge-1',
      });
      expect(lib.generateAuthenticationOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          rpID: 'console.example.com',
          userVerification: 'preferred',
          allowCredentials: [{ id: 'cred-1', transports: ['usb'] }],
        }),
      );
      expect(states.save).toHaveBeenCalledWith('webauthn_challenge', 'challenge-1', expect.any(Date), {
        userId: 'user-1',
        value: 'step_up',
      });
    });

    it('issues no options without credentials or without configuration', async () => {
      credentials.listForUser.mockResolvedValue([]);
      await expect(service.createAuthenticationOptions(user as never, 'login')).resolves.toBeNull();

      delete process.env.CORS_ORIGIN;
      credentials.listForUser.mockResolvedValue([stored]);
      await expect(service.createAuthenticationOptions(user as never, 'login')).resolves.toBeNull();
      expect(states.save).not.toHaveBeenCalled();
    });

    it('accepts a valid assertion and advances the counter with compare-and-set', async () => {
      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(true);
      expect(states.consume).toHaveBeenCalledWith('webauthn_challenge', 'challenge-1');
      expect(lib.verifyAuthenticationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'challenge-1',
          expectedOrigin: ['https://console.example.com'],
          expectedRPID: 'console.example.com',
          credential: expect.objectContaining({ id: 'cred-1', counter: 5 }),
        }),
      );
      expect(credentials.recordUse).toHaveBeenCalledWith('row-1', '5', 6);
    });

    it('rejects a challenge issued to another user or for another purpose', async () => {
      states.consume.mockResolvedValue({ userId: 'user-2', value: 'login' });
      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);

      states.consume.mockResolvedValue({ userId: 'user-1', value: 'step_up' });
      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);
      expect(lib.verifyAuthenticationResponse).not.toHaveBeenCalled();
    });

    it('rejects unknown, expired or already used challenges', async () => {
      states.consume.mockResolvedValue(null);

      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);
      expect(lib.verifyAuthenticationResponse).not.toHaveBeenCalled();
    });

    it('rejects credentials that do not belong to the user', async () => {
      credentials.findByCredentialIdForUser.mockResolvedValue(null);

      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);
      expect(credentials.findByCredentialIdForUser).toHaveBeenCalledWith('user-1', 'cred-1');
      expect(lib.verifyAuthenticationResponse).not.toHaveBeenCalled();
    });

    it('answers false (never throws) when verification fails, e.g. a counter going back', async () => {
      lib.verifyAuthenticationResponse.mockRejectedValue(new Error('Response counter value 3 was lower than expected'));

      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);
      expect(credentials.recordUse).not.toHaveBeenCalled();
    });

    it('rejects a concurrent second use of the same counter value', async () => {
      credentials.recordUse.mockResolvedValue(false);

      await expect(service.verifyAuthentication(user as never, assertion as never, 'login')).resolves.toBe(false);
    });

    it('rejects malformed responses without consuming anything', async () => {
      await expect(
        service.verifyAuthentication(user as never, { ...assertion, id: '' } as never, 'login'),
      ).resolves.toBe(false);
      await expect(
        service.verifyAuthentication(
          user as never,
          { ...assertion, response: { ...assertion.response, clientDataJSON: '!!' } } as never,
          'login',
        ),
      ).resolves.toBe(false);
      expect(states.consume).not.toHaveBeenCalled();
    });

    it('rejects a missing assertion (fails closed) without consuming anything', async () => {
      await expect(service.verifyAuthentication(user as never, undefined, 'login')).resolves.toBe(false);
      await expect(service.verifyAuthentication(user as never, null, 'step_up')).resolves.toBe(false);
      expect(states.consume).not.toHaveBeenCalled();
      expect(credentials.findByCredentialIdForUser).not.toHaveBeenCalled();
    });
  });

  describe('registration', () => {
    const registration = {
      id: 'cred-new',
      rawId: 'cred-new',
      type: 'public-key',
      response: { clientDataJSON: clientData('reg-1'), attestationObject: 'AA' },
      clientExtensionResults: {},
    };

    beforeEach(() => {
      states.consume.mockResolvedValue({ userId: 'user-1', value: 'registration' });
      lib.generateRegistrationOptions.mockResolvedValue({ challenge: 'reg-1' } as never);
      lib.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: { id: 'cred-new', publicKey: new Uint8Array([9, 9]), counter: 0, transports: ['usb', 'bogus'] },
          aaguid: '00000000-0000-0000-0000-000000000000',
          credentialDeviceType: 'multiDevice',
          credentialBackedUp: true,
        },
      } as never);
    });

    it('creates options with an opaque user handle, excluded existing credentials and no attestation', async () => {
      await expect(service.createRegistrationOptions(user as never)).resolves.toEqual({ challenge: 'reg-1' });

      const options = lib.generateRegistrationOptions.mock.calls[0][0];
      const handle = (usersRepository.update.mock.calls[0][1] as { webauthnUserHandle: string }).webauthnUserHandle;

      expect(handle).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(options.userID as Uint8Array).toString('base64url')).toBe(handle);
      expect(options).toMatchObject({
        rpName: 'Acme',
        rpID: 'console.example.com',
        userName: 'key@example.com',
        attestationType: 'none',
        excludeCredentials: [{ id: 'cred-1', transports: ['usb'] }],
      });
      expect(states.save).toHaveBeenCalledWith('webauthn_challenge', 'reg-1', expect.any(Date), {
        userId: 'user-1',
        value: 'registration',
      });
    });

    it('keeps an existing user handle', async () => {
      user.webauthnUserHandle = 'existing-handle';

      await service.createRegistrationOptions(user as never);
      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it('limits the number of credentials per user', async () => {
      credentials.listForUser.mockResolvedValue(new Array(WEBAUTHN_MAX_CREDENTIALS_PER_USER).fill(stored));

      await expect(service.createRegistrationOptions(user as never)).rejects.toThrow(BadRequestException);
      expect(states.save).not.toHaveBeenCalled();
    });

    it('is unavailable without configuration', async () => {
      delete process.env.CORS_ORIGIN;

      await expect(service.createRegistrationOptions(user as never)).rejects.toThrow(ServiceUnavailableException);
    });

    it('verifies and stores the credential with known transports only', async () => {
      const created = await service.registerCredential(user as never, 'Laptop', registration as never);

      expect(lib.verifyRegistrationResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          expectedChallenge: 'reg-1',
          expectedOrigin: ['https://console.example.com'],
          expectedRPID: 'console.example.com',
        }),
      );
      expect(credentials.create).toHaveBeenCalledWith({
        userId: 'user-1',
        credentialId: 'cred-new',
        publicKey: Buffer.from([9, 9]),
        signCount: '0',
        transports: ['usb'],
        aaguid: '00000000-0000-0000-0000-000000000000',
        deviceType: 'multiDevice',
        backedUp: true,
        name: 'Laptop',
      });
      expect(created.id).toBe('new');
    });

    it('rejects a registration challenge of a login ceremony', async () => {
      states.consume.mockResolvedValue({ userId: 'user-1', value: 'login' });

      await expect(service.registerCredential(user as never, 'Laptop', registration as never)).rejects.toThrow(
        BadRequestException,
      );
      expect(lib.verifyRegistrationResponse).not.toHaveBeenCalled();
    });

    it('rejects unverifiable and duplicate credentials', async () => {
      lib.verifyRegistrationResponse.mockRejectedValueOnce(new Error('Unexpected registration response origin'));
      await expect(service.registerCredential(user as never, 'Laptop', registration as never)).rejects.toThrow(
        'could not be verified',
      );

      credentials.existsByCredentialId.mockResolvedValue(true);
      await expect(service.registerCredential(user as never, 'Laptop', registration as never)).rejects.toThrow(
        'already registered',
      );
      expect(credentials.create).not.toHaveBeenCalled();
    });
  });
});
