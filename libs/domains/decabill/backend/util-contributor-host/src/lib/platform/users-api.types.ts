/** What contributors see of an account. */
export interface UserRecord {
  readonly id: string;
  readonly email: string;
}

/** The accounts of the current tenant. */
export interface UsersApi {
  findByIdForTenant(id: string): Promise<UserRecord | null>;
}
