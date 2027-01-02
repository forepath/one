import type { EntityManager } from 'typeorm';

import type { CustomerCloudAccountServiceDto } from '../dto/customer-cloud-account.dto';

/** A subscription as an email about it names it. */
export interface AccountSubscription {
  userId: string;
  number: string;
  /** Empty when the plan is gone. */
  planName: string;
}

/** Services that run in an account. They are live until their subscription has ended. Answered by whoever owns them. */
export interface AccountServicesApi {
  /** Services of the customer in the account with the newest first, also ended ones. */
  list(accountId: string, userId: string): Promise<CustomerCloudAccountServiceDto[]>;
  /** Number of live services by account. Accounts without one are missing. */
  countLive(accountIds: readonly string[]): Promise<Map<string, number>>;
  listLiveServiceTypeIds(accountId: string): Promise<string[]>;
  /** What the provider calls the live servers, at most 50 of them. */
  listLiveServerReferences(accountId: string): Promise<string[]>;
  /** Services forget the account. Runs in the transaction that deletes it. */
  release(accountId: string, manager: EntityManager): Promise<void>;
  findSubscription(subscriptionId: string): Promise<AccountSubscription | null>;
}
