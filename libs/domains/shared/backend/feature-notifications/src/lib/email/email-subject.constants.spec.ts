import { resolveEmailSubject } from '@forepath/shared/backend/util-email';

import { IDENTITY_EMAIL_SUBJECTS } from './email-subject.constants';

describe('IDENTITY_EMAIL_SUBJECTS', () => {
  it('resolves confirmation and reset subjects', () => {
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'email-confirmation', {})).toBe('Confirm your email');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'password-reset', {})).toBe('Reset your password');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'login-2fa', {})).toBe('Your login verification code');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'backup-code-used', {})).toBe('A backup code was used');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'backup-codes-rotated', {})).toBe('New backup codes created');
  });
});
