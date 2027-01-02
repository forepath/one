import { PaymentsEventsService } from './payments-events.service';

describe('PaymentsEventsService', () => {
  const events = { publish: jest.fn() };
  const service = new PaymentsEventsService(events as never);

  beforeEach(() => events.publish.mockClear());

  it('sends the event with its data and the customer', () => {
    service.publish('auto_billing.enabled', { id: 'record-1' }, 'user-1');

    expect(events.publish).toHaveBeenCalledWith('auto_billing.enabled', { id: 'record-1' }, 'user-1');
  });

  it('adds what belongs to the payment to the invoice', () => {
    service.publishPayment(
      'payment.failed',
      {
        id: 'inv-1',
        userId: 'user-1',
        invoiceNumber: 'INV-1',
        totalGross: 10,
        currency: 'EUR',
        createdAt: new Date('2027-01-01T00:00:00Z'),
      } as never,
      { processor: 'stripe' },
    );

    expect(events.publish).toHaveBeenCalledWith(
      'payment.failed',
      expect.objectContaining({ invoiceNumber: 'INV-1', processor: 'stripe' }),
      'user-1',
    );
  });
});
