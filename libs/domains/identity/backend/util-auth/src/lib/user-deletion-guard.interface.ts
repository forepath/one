/**
 * Injection token for an optional guard consulted before an account is deleted through the users API.
 * Consuming apps bind it when their own data still references accounts (e.g. invoices); unbound means no check.
 */
export const IDENTITY_USER_DELETION_GUARD = Symbol('IDENTITY_USER_DELETION_GUARD');

export interface IIdentityUserDeletionGuard {
  /** Throws (typically a `ConflictException`) when the account must not be deleted. */
  assertCanDeleteUser(userId: string): Promise<void>;
}
