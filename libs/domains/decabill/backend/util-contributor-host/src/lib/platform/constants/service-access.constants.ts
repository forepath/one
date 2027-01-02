import { SubscriptionStatus } from '../service-status.types';

/** Answer to customers who open a suspended service. */
export const SUSPENDED_SERVICE_MESSAGE = 'This service is suspended. Please contact support.';

/** With these, a service can still be opened and controlled until it is removed. */
export const LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES: ReadonlySet<SubscriptionStatus> = new Set([
  SubscriptionStatus.ACTIVE,
  SubscriptionStatus.PENDING_CANCEL,
  SubscriptionStatus.PENDING_WITHDRAWAL,
  SubscriptionStatus.PENDING_INSTANT_CANCEL,
  SubscriptionStatus.PENDING_CONFIG_CHANGE,
  SubscriptionStatus.PENDING_BACKORDER,
]);
