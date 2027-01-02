import type { SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

/** Subscriptions as promotions need them. Answered by whoever owns the subscriptions. */
export interface PromotionSubscriptionsApi {
  findById(id: string): Promise<SubscriptionRecord | null>;
  /** Answers 404 for an unknown one. */
  findByIdOrThrow(id: string): Promise<SubscriptionRecord>;
  /** Time that the next charge would cover if it was made now. `null` when there is nothing to charge. */
  findOpenChargePeriod(subscriptionId: string, planId: string): Promise<{ start: Date; end: Date } | null>;
}
