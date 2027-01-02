/** A service type that customers may run in their own account. */
export interface AccountServiceType {
  id: string;
  name: string;
  description: string | null;
  /** All providers of the service type. */
  providerIds: string[];
}

/** Service types that go with accounts. Answered by whoever owns the service types. */
export interface AccountServiceTypesApi {
  /** Active ones of the tenant with an active plan that allows own accounts, sorted by name. */
  listConnectable(): Promise<AccountServiceType[]>;
  /** Names by id. Ids that are gone are missing. */
  listNames(serviceTypeIds: readonly string[]): Promise<Map<string, string>>;
}
