import { LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES } from './constants/service-access.constants';
import { SubscriptionStatus } from './service-status.types';

export function isLiveAccessibleSubscriptionStatus(status: SubscriptionStatus): boolean {
  return LIVE_ACCESSIBLE_SUBSCRIPTION_STATUSES.has(status);
}
