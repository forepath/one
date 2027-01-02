import { IDENTITY_EMAIL_MESSAGES } from '@forepath/notification-delivery-api';
import { resolveEmailSubject } from '@forepath/shared/backend/util-email';
import { MessageCatalog, findMessageCatalogMismatches } from '@forepath/shared/backend/util-i18n';

import { IDENTITY_EMAIL_SUBJECTS } from './identity-emails.constants';

describe('IDENTITY_EMAIL_SUBJECTS', () => {
  it('resolves confirmation and reset subjects', () => {
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'email-confirmation', {})).toBe('Confirm your email');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'password-reset', {})).toBe('Reset your password');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'login-2fa', {})).toBe('Your login verification code');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'backup-code-used', {})).toBe('A backup code was used');
    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'backup-codes-rotated', {})).toBe('New backup codes created');
  });

  it('translates subjects with a catalog', () => {
    const translate = new MessageCatalog(IDENTITY_EMAIL_MESSAGES).forLanguage('de');

    expect(resolveEmailSubject(IDENTITY_EMAIL_SUBJECTS, 'password-reset', {}, translate)).toBe('Passwort zurücksetzen');
  });
});

describe('IDENTITY_EMAIL_MESSAGES', () => {
  it('has the same keys and parameters in every language', () => {
    expect(findMessageCatalogMismatches(IDENTITY_EMAIL_MESSAGES)).toEqual([]);
  });
});
