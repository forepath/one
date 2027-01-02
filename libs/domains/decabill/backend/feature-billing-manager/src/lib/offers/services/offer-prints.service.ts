import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';

import { OffersRepository } from '../repositories/offers.repository';
import { assertOfferAccepted } from '../utils/offer-capabilities.util';

import { buildOrderConfirmationNumber } from './offer-pdf-presentation.util';

/** Creates jobs that print offers and order confirmations. */
@Injectable()
export class OfferPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly offers: OffersRepository,
  ) {}

  async printOffer(offerId: string, adminUserId?: string): Promise<SpoolJob> {
    const offer = await this.offers.findByIdOrThrow(offerId);

    return await this.output.createJob({
      kind: SpoolJobKind.OFFER_DOCUMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Offer ${offer.offerNumber ?? offerId}`,
      payload: { offerId },
      createdByUserId: adminUserId ?? null,
    });
  }

  async printConfirmation(offerId: string, adminUserId?: string): Promise<SpoolJob> {
    const offer = await this.offers.findByIdOrThrow(offerId);

    assertOfferAccepted(offer);

    return await this.output.createJob({
      kind: SpoolJobKind.OFFER_DOCUMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Order confirmation ${offer.confirmationNumber ?? buildOrderConfirmationNumber(offer)}`,
      payload: { offerId, document: 'confirmation' },
      createdByUserId: adminUserId ?? null,
    });
  }
}
