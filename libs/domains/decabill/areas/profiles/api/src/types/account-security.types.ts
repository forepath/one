/** How well the account behind a profile is protected. No secrets and no tokens. */
export interface AccountSecuritySummary<Time = string> {
  userId: string;
  email: string;
  role: string;
  createdAt: Time;
  emailConfirmedAt: Time | null;
  lockedAt: Time | null;
  externalProvider: string | null;
  totpEnabled: boolean;
  emailTwoFactorEnabled: boolean;
  webauthnCredentialCount: number;
  twoFactorEnabled: boolean;
  activeSessionCount: number;
  lastActivityAt: Time | null;
  /** Failures in a row of the password or the second factor, whichever is higher. */
  failedSignInCount: number;
  failedSignInThreshold: number;
  signInBlockedUntil: Time | null;
}
