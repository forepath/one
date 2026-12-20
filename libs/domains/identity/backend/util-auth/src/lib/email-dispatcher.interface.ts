/**
 * Injection token for an optional email dispatcher used by identity auth flows.
 * Consuming apps provide EmailNotificationDispatcherService (or a thin adapter).
 */
export const IDENTITY_EMAIL_DISPATCHER = Symbol('IDENTITY_EMAIL_DISPATCHER');

export interface IdentityEmailPublishInput {
  eventType:
    | 'user.email_confirmation_requested'
    | 'user.password_reset_requested'
    | 'user.login_2fa_requested'
    | 'user.backup_code_used'
    | 'user.backup_codes_rotated';
  to: string;
  templateKey: 'email-confirmation' | 'password-reset' | 'login-2fa' | 'backup-code-used' | 'backup-codes-rotated';
  templateContext: Record<string, unknown>;
  /** Account the email is about; lets the consuming app pick the account's preferred output language. */
  userId?: string;
}

/**
 * Enqueues identity transactional mail; callers should await so Redis failures surface.
 */
export interface IIdentityEmailDispatcher {
  publishEmail(input: IdentityEmailPublishInput): Promise<void>;
}
