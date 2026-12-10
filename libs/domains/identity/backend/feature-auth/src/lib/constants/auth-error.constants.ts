/** Stable machine-readable code for unconfirmed email on interactive login. */
export const EMAIL_NOT_CONFIRMED_CODE = 'EMAIL_NOT_CONFIRMED';

export const EMAIL_NOT_CONFIRMED_MESSAGE = 'Email not confirmed. Please confirm your email before logging in.';

/** Stable machine-readable code when a second factor is required on interactive login. */
export const LOGIN_2FA_REQUIRED_CODE = 'LOGIN_2FA_REQUIRED';

export const LOGIN_2FA_REQUIRED_MESSAGE =
  'Two-factor authentication required. Enter the verification code to continue.';

/** Submitted second-factor code was wrong or expired (not a fresh challenge). */
export const LOGIN_2FA_INVALID_CODE = 'LOGIN_2FA_INVALID';

export const LOGIN_2FA_INVALID_MESSAGE = 'Invalid verification code. Please try again.';

/**
 * Second factors: `email` (OTP, only without a strong factor), `totp` (authenticator app), `webauthn` (security key,
 * platform authenticator such as Windows Hello, passkey) and `backup_code` (single-use fallback, offered last).
 */
export type Login2faMethod = 'email' | 'totp' | 'webauthn' | 'backup_code';

/** Force login 2FA is on unless DISABLE_FORCE_LOGIN_2FA is exactly "true". */
export function isForceLogin2faEnabled(): boolean {
  return process.env.DISABLE_FORCE_LOGIN_2FA !== 'true';
}

/** Stable machine-readable code (429) while a factor of the account is locked after repeated failures. */
export const AUTH_THROTTLED_CODE = 'AUTH_THROTTLED';

export const AUTH_THROTTLED_MESSAGE = 'Too many failed attempts. Please wait a moment and try again.';

/** Generic login failure (unknown account, wrong password, locked / external / unconfirmed with a wrong password). */
export const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

/** A sensitive action (PAT create / scope widening) needs the second factor of the account. */
export const STEP_UP_2FA_REQUIRED_CODE = 'STEP_UP_2FA_REQUIRED';

/** The second factor submitted for a step-up was wrong or expired. */
export const STEP_UP_2FA_INVALID_CODE = 'STEP_UP_2FA_INVALID';

export const STEP_UP_REQUIRED_MESSAGE = 'Please confirm this action with your current password.';

export const STEP_UP_SAML_REQUIRED_MESSAGE = 'Please sign in again to confirm this action.';
