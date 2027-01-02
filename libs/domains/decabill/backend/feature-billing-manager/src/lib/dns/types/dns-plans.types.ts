import type { CustomerCloudAccountMode } from '@forepath/decabill/backend/util-contributor-host';

/** Plans of the tenant. Answered by whoever owns the plans. */
export interface DnsPlansApi {
  /** Answers 404 for an unknown one. */
  assertExists(planId: string): Promise<void>;
  /** Names by id. Ids that are gone are missing. */
  listNames(planIds: readonly string[]): Promise<Map<string, string>>;
  /** Whether own domains may or must be in a DNS account of the customer, by plan. */
  listAccountModes(planIds: readonly string[]): Promise<Map<string, CustomerCloudAccountMode>>;
}
