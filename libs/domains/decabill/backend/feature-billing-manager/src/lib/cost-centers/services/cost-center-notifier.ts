import { runWithTenantId } from '@forepath/shared/backend';

import type { BillingNotificationEventType } from '../../notifications/billing-notification.events';
import type { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';

/**
 * Publishes a cost accounting webhook event in the scope of the tenant that was written (global views may write to
 * another tenant than the request's). Best effort: delivery never affects the booking.
 */
export function publishCostCenterEvent(
  publisher: BillingNotificationPublisher | undefined,
  tenantId: string,
  type: BillingNotificationEventType,
  data: Record<string, unknown>,
): void {
  if (!publisher) {
    return;
  }

  try {
    runWithTenantId(tenantId, () => publisher.publish(type, { tenantId, ...data }));
  } catch {
    // Webhooks are best effort.
  }
}
