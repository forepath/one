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
