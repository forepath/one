import * as path from 'path';

import type { OfferEntity } from '../entities/offer.entity';

export function buildOfferPdfStorageKey(offer: Pick<OfferEntity, 'id' | 'userId'>, fileSuffix = '.pdf'): string {
  const fileName = `${offer.id}${fileSuffix}`;

  return path.join(offer.userId, fileName);
}

/** Order confirmation PDF next to the offer PDF (`{userId}/{offerId}-confirmation.pdf`). */
export function buildOrderConfirmationPdfStorageKey(offer: Pick<OfferEntity, 'id' | 'userId'>): string {
  return buildOfferPdfStorageKey(offer, '-confirmation.pdf');
}
