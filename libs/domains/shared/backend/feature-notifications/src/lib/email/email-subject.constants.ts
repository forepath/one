import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

export const IDENTITY_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'email-confirmation': 'Confirm your email',
  'password-reset': 'Reset your password',
  'login-2fa': 'Your login verification code',
  'backup-code-used': 'A backup code was used',
  'backup-codes-rotated': 'New backup codes created',
};

export const IDENTITY_EMAIL_EVENTS = [
  'user.email_confirmation_requested',
  'user.password_reset_requested',
  'user.login_2fa_requested',
  'user.backup_code_used',
  'user.backup_codes_rotated',
] as const;

export type IdentityEmailEventType = (typeof IDENTITY_EMAIL_EVENTS)[number];
