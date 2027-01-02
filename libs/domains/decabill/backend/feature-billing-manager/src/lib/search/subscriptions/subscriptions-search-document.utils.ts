import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { BackorderEntity } from '../../entities/backorder.entity';
import type { SubscriptionEntity } from '../../entities/subscription.entity';

export function mapSubscriptionToSearchDocument(
  subscription: SubscriptionEntity,
  tenantId: string,
  extras?: { planName?: string | null; userEmail?: string | null; serviceNames?: string | null },
): TenantSearchDocument {
  return toSearchDocument(
    'subscriptions',
    { id: subscription.id, tenantId },
    {
      number: subscription.number,
      customerOrderReference: subscription.customerOrderReference,
      status: subscription.status,
      userId: subscription.userId,
      planId: subscription.planId,
      planName: extras?.planName,
      serviceNames: extras?.serviceNames,
      userEmail: extras?.userEmail,
    },
  );
}

export function mapBackorderToSearchDocument(backorder: BackorderEntity, tenantId: string): TenantSearchDocument {
  return toSearchDocument(
    'backorders',
    { id: backorder.id, tenantId },
    {
      status: backorder.status,
      failureReason: backorder.failureReason,
      userId: backorder.userId,
      planId: backorder.planId,
      serviceTypeId: backorder.serviceTypeId,
      // Intentionally omit requestedConfigSnapshot
    },
  );
}
