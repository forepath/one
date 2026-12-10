import * as browser from '@simplewebauthn/browser';

import {
  createWebAuthnCredential,
  isWebAuthnUsable,
  requestWebAuthnAssertion,
  WebAuthnClientError,
} from './webauthn-client';

jest.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: jest.fn(() => true),
  startAuthentication: jest.fn(),
  startRegistration: jest.fn(),
}));

const lib = browser as jest.Mocked<typeof browser>;

describe('webauthn-client', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    lib.browserSupportsWebAuthn.mockReturnValue(true);
    delete (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession;
  });

  it('is usable in browsers on a hostname origin', () => {
    expect(isWebAuthnUsable('console.example.com')).toBe(true);
    expect(isWebAuthnUsable('localhost')).toBe(true);
  });

  it('is not usable on IP-address origins (desktop consoles on 127.0.0.1) or in the desktop apps', () => {
    expect(isWebAuthnUsable('127.0.0.1')).toBe(false);
    expect(isWebAuthnUsable('[::1]')).toBe(false);

    (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession = {
      getRefreshToken: () => null,
      setRefreshToken: () => undefined,
    };
    expect(isWebAuthnUsable('localhost')).toBe(false);
  });

  it('is not usable without browser support', () => {
    lib.browserSupportsWebAuthn.mockReturnValue(false);
    expect(isWebAuthnUsable('localhost')).toBe(false);
  });

  it('passes the options to the browser and maps failures', async () => {
    lib.startAuthentication.mockResolvedValue({ id: 'cred' } as never);
    await expect(requestWebAuthnAssertion({ challenge: 'c' } as never)).resolves.toEqual({ id: 'cred' });
    expect(lib.startAuthentication).toHaveBeenCalledWith({ optionsJSON: { challenge: 'c' } });

    lib.startAuthentication.mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    await expect(requestWebAuthnAssertion({ challenge: 'c' } as never)).rejects.toMatchObject({ reason: 'cancelled' });

    lib.startRegistration.mockRejectedValue(
      Object.assign(new Error('dupe'), { code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' }),
    );
    await expect(createWebAuthnCredential({ challenge: 'c' } as never)).rejects.toMatchObject({
      reason: 'already-registered',
    });
  });

  it('refuses to prompt where WebAuthn is not usable', async () => {
    lib.browserSupportsWebAuthn.mockReturnValue(false);

    await expect(requestWebAuthnAssertion({ challenge: 'c' } as never)).rejects.toBeInstanceOf(WebAuthnClientError);
    expect(lib.startAuthentication).not.toHaveBeenCalled();
  });
});
