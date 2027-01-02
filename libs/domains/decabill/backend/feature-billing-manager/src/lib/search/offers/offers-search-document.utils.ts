import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { OfferEntity } from '../../offers/entities/offer.entity';

export function mapOfferToSearchDocument(
  offer: OfferEntity,
  tenantId: string,
  extras?: { userEmail?: string | null },
): TenantSearchDocument {
  return toSearchDocument(
    'offers',
    { id: offer.id, tenantId },
    {
      offerNumber: offer.offerNumber,
      customerOrderReference: offer.customerOrderReference,
      status: offer.status,
      userId: offer.userId,
      userEmail: extras?.userEmail,
    },
  );
}
