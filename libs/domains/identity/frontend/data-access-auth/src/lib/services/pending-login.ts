import type { SecondFactorChallenge } from './second-factor';

/**
 * Password of a sign-in that is waiting for its second factor (`/login-2fa`).
 *
 * Kept in memory only: never in web storage and never in NgRx actions or state (devtools would show it). A reload
 * loses it and the user signs in again.
 */
class PendingLoginPassword {
  private password: string | null = null;

  set(password: string): void {
    this.password = password;
  }

  get(): string | null {
    return this.password;
  }

  clear(): void {
    this.password = null;
  }
}

/** The pending login 2FA password of this page (see {@link PendingLoginPassword}). */
export const pendingLoginPassword = new PendingLoginPassword();

/**
 * Second-factor challenge of the pending sign-in (offered methods, WebAuthn request options). In memory only, like
 * the password: the request options are bound to this sign-in attempt and expire after a few minutes.
 */
class PendingLoginChallenge {
  private challenge: SecondFactorChallenge | null = null;

  set(challenge: SecondFactorChallenge): void {
    this.challenge = challenge;
  }

  get(): SecondFactorChallenge | null {
    return this.challenge;
  }

  clear(): void {
    this.challenge = null;
  }
}

/** The second-factor challenge of the pending login (see {@link PendingLoginChallenge}). */
export const pendingLoginChallenge = new PendingLoginChallenge();
