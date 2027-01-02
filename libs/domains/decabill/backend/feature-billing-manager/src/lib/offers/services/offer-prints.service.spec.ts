// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { BadRequestException } from '@nestjs/common';

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { OfferPrintsService } from './offer-prints.service';

describe('OfferPrintsService', () => {
  const offers = { findByIdOrThrow: jest.fn() };
  const prints = new OfferPrintsService(createTestOutput() as never, offers as never);

  it('prints an offer, and its confirmation once it is accepted', async () => {
    offers.findByIdOrThrow.mockResolvedValue({ offerNumber: 'OFF-1', status: 'accepted' });

    await expect(prints.printOffer('o1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.offer_document', 'Offer OFF-1', { offerId: 'o1' }),
    );
    await expect(prints.printConfirmation('o1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.offer_document', 'Order confirmation OFF-1-OC', { offerId: 'o1', document: 'confirmation' }),
    );

    offers.findByIdOrThrow.mockResolvedValue({ offerNumber: 'OFF-1', status: 'archived' });
    await expect(prints.printConfirmation('o1')).rejects.toBeInstanceOf(BadRequestException);
  });
});
