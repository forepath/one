import { OffersEventsService } from './offers-events.service';

describe('OffersEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new OffersEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  const offer = { id: 'offer-1', userId: 'user-1', offerNumber: 'OFF-1', confirmationNumber: 'OFF-1-OC' };

  it('sends only identifiers of a deleted draft', () => {
    service.publishOfferDeleted({ ...offer, offerNumber: null } as never);

    expect(events.publish).toHaveBeenCalledWith('offer.deleted', { offerId: 'offer-1', offerNumber: null }, 'user-1');
  });

  it('tells who released a held invoice', () => {
    const invoice = { id: 'inv-1', invoiceNumber: 'INV-1', totalGross: '11.90', currency: 'EUR', issuedAt: null };

    service.publishOfferInvoiceReleased(offer as never, invoice as never, 'schedule');

    expect(events.publish).toHaveBeenCalledWith(
      'offer.invoice.released',
      {
        offerId: 'offer-1',
        offerNumber: 'OFF-1',
        invoiceId: 'inv-1',
        invoiceNumber: 'INV-1',
        totalGross: 11.9,
        currency: 'EUR',
        issuedAt: null,
        releasedBy: 'schedule',
      },
      'user-1',
    );
  });
});
