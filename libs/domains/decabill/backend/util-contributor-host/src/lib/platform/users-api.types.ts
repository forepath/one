/** What contributors see of an account. */
export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly role: string;
}

/** The accounts of the current tenant. */
export interface UsersApi {
  findByIdForTenant(id: string): Promise<UserRecord | null>;
}

/** What somebody entered to confirm a sensitive action. Never log it. */
export interface UserConfirmationProof {
  currentPassword?: string;
  code?: string;
  method?: 'email' | 'totp' | 'webauthn' | 'backup_code';
  /** Answer of the security key as the browser returns it. */
  webauthn?: object;
}

/** Asks for the password again before something sensitive happens. */
export interface UserConfirmationApi {
  /** Whether the account has a password here that `assertConfirmed` asks for. */
  canConfirm(userId: string): Promise<boolean>;
  /**
   * Refuses the request (401) without the right password and second factor. Accounts without a local password have
   * nothing to enter.
   */
  assertConfirmed(principal: { userId: string; sid?: string }, proof: UserConfirmationProof): Promise<void>;
}
