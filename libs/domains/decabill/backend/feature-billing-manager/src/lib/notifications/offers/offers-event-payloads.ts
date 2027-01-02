import type { OfferEntity } from '../../offers/entities/offer.entity';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';

export function toOfferPayload(offer: OfferEntity): Record<string, unknown> {
  return {
    id: offer.id,
    userId: offer.userId,
    offerNumber: offer.offerNumber ?? null,
    status: offer.status,
    currency: offer.currency,
    totalGross: Number(offer.totalGross),
    expiresAt: offer.expiresAt?.toISOString() ?? null,
    archivedAt: offer.archivedAt?.toISOString() ?? null,
    acceptedAt: offer.acceptedAt?.toISOString() ?? null,
    declinedAt: offer.declinedAt?.toISOString() ?? null,
    expiredAt: offer.expiredAt?.toISOString() ?? null,
    revokedAt: offer.revokedAt?.toISOString() ?? null,
    acceptedByAdmin: offer.acceptedByAdmin === true,
    invoicingMode: offer.invoicingMode ?? null,
    invoiceDelayDays: offer.invoiceDelayDays ?? null,
    confirmationNumber: offer.confirmationNumber ?? null,
    customerReferences: toCustomerReferencesPayload(offer),
    customerReferenceRequired: offer.customerReferenceRequired === true,
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt.toISOString(),
  };
}
