import type { SubscriptionEntity } from '../../entities/subscription.entity';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';

import type { SubscriptionPlanBillingFields } from './subscriptions-events.types';

/** Webhook-safe provision failure text: no multiline blobs or overly long provider dumps. */
export function sanitizeProvisioningErrorMessage(message: string): string {
  const normalized = message.replace(/[\r\n\t]+/g, ' ').trim();

  if (!normalized) {
    return 'Provisioning failed';
  }

  return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
}

export function toSubscriptionPayload(
  subscription: SubscriptionEntity,
  plan?: SubscriptionPlanBillingFields,
): Record<string, unknown> {
  return {
    id: subscription.id,
    number: subscription.number,
    planId: subscription.planId,
    userId: subscription.userId,
    status: subscription.status,
    currentPeriodStart: subscription.currentPeriodStart?.toISOString() ?? null,
    currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
    nextBillingAt: subscription.nextBillingAt?.toISOString() ?? null,
    cancelRequestedAt: subscription.cancelRequestedAt?.toISOString() ?? null,
    cancelEffectiveAt: subscription.cancelEffectiveAt?.toISOString() ?? null,
    billInAdvance: plan?.billInAdvance === true,
    billingIntervalType: plan?.billingIntervalType ?? null,
    customerReferences: toCustomerReferencesPayload(subscription),
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString(),
  };
}
