import { runWithTenantId } from '@forepath/shared/backend';

import type { CostCentersEventsService } from '../../notifications/cost-centers/cost-centers-events.service';
import type { CostCentersEventType } from '../../notifications/cost-centers/cost-centers-events.types';

/**
 * Publishes a cost accounting webhook event in the scope of the tenant that was written (global views may write to
 * another tenant than the request's). Best effort: delivery never affects the booking.
 */
export function publishCostCenterEvent(
  publisher: CostCentersEventsService | undefined,
  tenantId: string,
  type: CostCentersEventType,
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
