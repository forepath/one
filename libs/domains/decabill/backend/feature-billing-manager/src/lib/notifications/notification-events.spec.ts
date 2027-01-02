import type { NotificationsApi } from '@decabill/notifications-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import type { InvoiceEntity } from '../entities/invoice.entity';

import { DunningEventsService } from './dunning/dunning-events.service';
import { InvoicesEventsService } from './invoices/invoices-events.service';
import { createEvents } from './notification-services.testing';
import { OffersEventsService } from './offers/offers-events.service';
import { PurchasingEventsService } from './purchasing/purchasing-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

const createServices = (api: NotificationsApi) => ({
  invoices: new InvoicesEventsService(api),
  purchasing: new PurchasingEventsService(api),
  offers: new OffersEventsService(api),
  dunning: new DunningEventsService(api),
});

describe('emails to customers', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('documents, letters, spool jobs and accounting', () => {
    const setup = () => {
      const dispatcher = { publish: jest.fn() };
      const publisher = createServices(createEvents(dispatcher));
      const calls = () => (dispatcher.publish as jest.Mock).mock.calls;
      const last = () =>
        calls()[calls().length - 1]?.[0] as {
          type: string;
          scopeKey: string;
          clientId?: string;
          data: Record<string, unknown>;
        };

      return { publisher, last };
    };

    it('adds the settlement origin to invoice and supplier invoice events', () => {
      const { publisher, last } = setup();

      publisher.invoices.publishInvoice(
        'invoice.unpaid',
        {
          id: 'inv-1',
          userId: 'user-1',
          status: InvoiceStatus.ISSUED,
          currency: 'EUR',
          totalGross: 10,
          balanceDue: 10,
          createdAt: new Date('2026-07-01T10:00:00.000Z'),
        } as InvoiceEntity,
        { source: 'bank_match', bankTransactionId: 'bt-1' },
      );
      expect(last().data).toEqual(
        expect.objectContaining({ source: 'bank_match', bankTransactionId: 'bt-1', matchMode: null }),
      );

      publisher.purchasing.publishSupplierInvoicePaid({ invoiceId: 'si-1', supplierId: 'sup-1' });
      expect(last().data).toEqual({ invoiceId: 'si-1', supplierId: 'sup-1' });

      publisher.purchasing.publishSupplierInvoicePaid(
        { invoiceId: 'si-1', supplierId: 'sup-1' },
        { source: 'bank_match', bankTransactionId: 'bt-1', matchMode: 'manual' },
      );
      expect(last().data).toEqual({
        invoiceId: 'si-1',
        supplierId: 'sup-1',
        source: 'bank_match',
        bankTransactionId: 'bt-1',
        matchMode: 'manual',
      });
    });

    it('publishes send events with identifiers and channel only', () => {
      const { publisher, last } = setup();
      const context = { channel: 'letter' as const, sentAt: new Date('2026-12-01T09:00:00.000Z'), spoolJobId: 'job-1' };

      publisher.invoices.publishInvoiceSent(
        { id: 'inv-1', userId: 'user-1', invoiceNumber: 'INV-1' },
        'credit_note',
        context,
      );
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'invoice.sent',
          clientId: 'user-1',
          data: {
            invoiceId: 'inv-1',
            invoiceNumber: 'INV-1',
            userId: 'user-1',
            documentKind: 'credit_note',
            channel: 'letter',
            sentAt: '2026-12-01T09:00:00.000Z',
            spoolJobId: 'job-1',
            supplementary: false,
          },
        }),
      );

      publisher.offers.publishOfferSent(
        { id: 'off-1', userId: 'user-1', offerNumber: 'OFF-1' },
        { channel: 'manual', sentAt: '2026-12-01' },
      );
      expect(Object.keys(last().data).sort()).toEqual(
        ['channel', 'offerId', 'offerNumber', 'sentAt', 'spoolJobId', 'supplementary', 'userId'].sort(),
      );

      publisher.dunning.publishDunningNoticeSent(
        { id: 'n-1', number: 'DN-1', invoiceId: 'inv-1', level: 2, userId: 'user-1' },
        { channel: 'email', sentAt: '2026-12-01T00:00:00.000Z' },
      );
      expect(last().data).toEqual(expect.objectContaining({ noticeId: 'n-1', noticeNumber: 'DN-1', level: 2 }));

      publisher.offers.publishOfferDeleted({ id: 'off-1', offerNumber: null, userId: 'user-1' });
      expect(last()).toEqual(
        expect.objectContaining({
          type: 'offer.deleted',
          clientId: 'user-1',
          data: { offerId: 'off-1', offerNumber: null },
        }),
      );
    });
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: ReturnType<typeof createServices>;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = createServices(createEvents(dispatcher));
    });

    it('publishes manual and supplier invoice draft changes', () => {
      const invoice = {
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
        currency: 'EUR',
        totalGross: 100,
        balanceDue: 100,
        createdAt: new Date('2026-07-01T10:00:00.000Z'),
      } as InvoiceEntity;

      publisher.invoices.publishInvoiceDraft('invoice.updated', invoice);

      expect(last()).toEqual(
        expect.objectContaining({
          type: 'invoice.updated',
          clientId: 'user-1',
          data: expect.objectContaining({ id: 'inv-1', totalGross: 100 }),
        }),
      );

      publisher.invoices.publishInvoiceDraft('invoice.deleted', invoice);

      expect(last().data).toEqual({
        id: 'inv-1',
        subscriptionId: null,
        projectId: null,
        offerId: null,
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
      });

      publisher.purchasing.publishSupplierInvoiceDraft('supplier_invoice.deleted', {
        invoiceId: 'si-1',
        supplierId: 'sup-1',
      });

      expect(last()).toEqual(
        expect.objectContaining({ type: 'supplier_invoice.deleted', data: { invoiceId: 'si-1', supplierId: 'sup-1' } }),
      );
    });
  });
});
