import '@angular/localize/init';
import { HttpErrorResponse } from '@angular/common/http';
import { reflectComponentType } from '@angular/core';

import { CONTRIBUTOR_SECOND_FACTOR } from './contributor-second-factor';

describe('CONTRIBUTOR_SECOND_FACTOR', () => {
  const refuse = (code: string): HttpErrorResponse =>
    new HttpErrorResponse({ status: 403, error: { code, method: 'totp', methods: ['totp', 'backup_code'] } });

  it('reads what a confirmation asks for, and nothing else', () => {
    expect(CONTRIBUTOR_SECOND_FACTOR.readChallenge(refuse('STEP_UP_2FA_REQUIRED'))).toEqual({
      code: 'STEP_UP_2FA_REQUIRED',
      method: 'totp',
      methods: ['totp', 'backup_code'],
      webauthn: null,
    });
    expect(CONTRIBUTOR_SECOND_FACTOR.readChallenge(refuse('LOGIN_2FA_REQUIRED'))).toBeNull();
  });

  it('knows when a code is complete and how the server wants it', () => {
    expect(CONTRIBUTOR_SECOND_FACTOR.isCodeComplete('totp', '12345')).toBe(false);
    expect(CONTRIBUTOR_SECOND_FACTOR.isCodeComplete('backup_code', 'abcde-12345')).toBe(true);
    expect(CONTRIBUTOR_SECOND_FACTOR.normalizeCode('backup_code', 'abcde12345')).toBe('ABCDE-12345');
  });

  it('has every binding that the directive for contributors sets', () => {
    const mirror = reflectComponentType(CONTRIBUTOR_SECOND_FACTOR.component);
    const inputs = mirror?.inputs.map(({ templateName }) => templateName) ?? [];
    const outputs = mirror?.outputs.map(({ templateName }) => templateName) ?? [];

    expect(inputs).toEqual(
      expect.arrayContaining(['idPrefix', 'methods', 'webauthnOptions', 'autoStart', 'disabled', 'method', 'code']),
    );
    expect(outputs).toEqual(expect.arrayContaining(['methodChange', 'codeChange', 'assertion']));
  });
});
