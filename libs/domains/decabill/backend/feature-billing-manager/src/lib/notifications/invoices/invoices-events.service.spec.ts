import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { createEvents } from '../notification-services.testing';

import { InvoicesEventsService } from './invoices-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('InvoicesEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  it('publishes invoice events with tenant scope and client id', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new InvoicesEventsService(createEvents(dispatcher));
    const invoice = {
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.DRAFT,
      currency: 'EUR',
      totalGross: 100,
      balanceDue: 100,
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
    } as InvoiceEntity;

    publisher.publishInvoice('invoice.created', invoice);

    expect(dispatcher.publish).toHaveBeenCalledWith({
      type: 'invoice.created',
      scopeKey: 'tenant-a',
      clientId: 'user-1',
      data: expect.objectContaining({
        id: 'inv-1',
        userId: 'user-1',
        status: InvoiceStatus.DRAFT,
      }),
    });
  });

  it('publishes invoice.paid with paidAt', () => {
    const dispatcher = {
      publish: jest.fn(),
    };
    const publisher = new InvoicesEventsService(createEvents(dispatcher));

    publisher.publishInvoice('invoice.paid', {
      id: 'inv-1',
      userId: 'user-1',
      status: InvoiceStatus.PAID,
      currency: 'EUR',
      totalGross: 100,
      balanceDue: 0,
      paidAt: new Date('2026-07-03T10:00:00.000Z'),
      createdAt: new Date('2026-07-01T10:00:00.000Z'),
    } as InvoiceEntity);

    expect(dispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'invoice.paid',
        clientId: 'user-1',
        data: expect.objectContaining({ id: 'inv-1', status: InvoiceStatus.PAID, paidAt: '2026-07-03T10:00:00.000Z' }),
      }),
    );
  });
});
