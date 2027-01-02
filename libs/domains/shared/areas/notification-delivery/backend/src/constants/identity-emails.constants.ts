import type { EmailSubjectBuilder, EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

/** Subjects of the identity emails; translated when the module has a message catalog, English otherwise. */
const identitySubject =
  (key: string, english: string): EmailSubjectBuilder =>
  (_context, translate) =>
    translate ? translate(key) : english;

export const IDENTITY_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'email-confirmation': identitySubject('identity.emailConfirmation.subject', 'Confirm your email'),
  'password-reset': identitySubject('identity.passwordReset.subject', 'Reset your password'),
  'login-2fa': identitySubject('identity.login2fa.subject', 'Your login verification code'),
  'backup-code-used': identitySubject('identity.backupCodeUsed.subject', 'A backup code was used'),
  'backup-codes-rotated': identitySubject('identity.backupCodesRotated.subject', 'New backup codes created'),
};

export const IDENTITY_EMAIL_EVENTS = [
  'user.email_confirmation_requested',
  'user.password_reset_requested',
  'user.login_2fa_requested',
  'user.backup_code_used',
  'user.backup_codes_rotated',
] as const;

export type IdentityEmailEventType = (typeof IDENTITY_EMAIL_EVENTS)[number];
