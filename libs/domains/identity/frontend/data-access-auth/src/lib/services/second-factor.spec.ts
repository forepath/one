import { HttpErrorResponse } from '@angular/common/http';

import {
  isSecondFactorCodeComplete,
  normalizeSecondFactorCode,
  readSecondFactorChallenge,
  secondFactorProofBody,
} from './second-factor';

describe('readSecondFactorChallenge', () => {
  const codes = ['LOGIN_2FA_REQUIRED', 'LOGIN_2FA_INVALID'];
  const error = (body: unknown) => new HttpErrorResponse({ status: 401, error: body });

  it('reads method, offered methods and WebAuthn request options', () => {
    const options = { challenge: 'abc', allowCredentials: [] };

    expect(
      readSecondFactorChallenge(
        error({
          code: 'LOGIN_2FA_REQUIRED',
          method: 'webauthn',
          methods: ['webauthn', 'totp', 'bogus'],
          webauthn: options,
        }),
        codes,
      ),
    ).toEqual({ code: 'LOGIN_2FA_REQUIRED', method: 'webauthn', methods: ['webauthn', 'totp'], webauthn: options });
  });

  it('falls back to the single method of older APIs and ignores malformed options', () => {
    expect(
      readSecondFactorChallenge(error({ code: 'LOGIN_2FA_INVALID', method: 'totp', webauthn: {} }), codes),
    ).toEqual({
      code: 'LOGIN_2FA_INVALID',
      method: 'totp',
      methods: ['totp'],
      webauthn: null,
    });
  });

  it('ignores other codes, unknown methods and non-HTTP errors', () => {
    expect(readSecondFactorChallenge(error({ code: 'STEP_UP_2FA_REQUIRED', method: 'totp' }), codes)).toBeNull();
    expect(readSecondFactorChallenge(error({ code: 'LOGIN_2FA_REQUIRED', method: 'sms' }), codes)).toBeNull();
    expect(readSecondFactorChallenge(new Error('x'), codes)).toBeNull();
    expect(readSecondFactorChallenge(error('text'), codes)).toBeNull();
  });
});

describe('secondFactorProofBody', () => {
  it('sends only the fields that are set', () => {
    expect(secondFactorProofBody(undefined)).toEqual({});
    expect(secondFactorProofBody({ code: '123456' })).toEqual({ code: '123456' });
    expect(secondFactorProofBody({ method: 'webauthn', webauthn: { id: 'x' } as never })).toEqual({
      method: 'webauthn',
      webauthn: { id: 'x' },
    });
  });
});

describe('second-factor codes', () => {
  it('normalizes per method', () => {
    expect(normalizeSecondFactorCode('backup_code', 'abcdefghjk')).toBe('ABCDE-FGHJK');
    expect(normalizeSecondFactorCode('backup_code', 'abcde-fghjk')).toBe('ABCDE-FGHJK');
    expect(normalizeSecondFactorCode('email', 'abc123')).toBe('ABC123');
    expect(normalizeSecondFactorCode('totp', ' 123456 ')).toBe('123456');
  });

  it('knows when a code is complete', () => {
    expect(isSecondFactorCodeComplete('backup_code', 'ABCDE-FGHJK')).toBe(true);
    expect(isSecondFactorCodeComplete('backup_code', 'ABC123')).toBe(false);
    expect(isSecondFactorCodeComplete('totp', '123456')).toBe(true);
    expect(isSecondFactorCodeComplete('totp', 'ABC123')).toBe(false);
    expect(isSecondFactorCodeComplete('email', 'ABC123')).toBe(true);
  });
});
