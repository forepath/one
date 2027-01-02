import { PaymentsEmailsService } from './payments-emails.service';

describe('PaymentsEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new PaymentsEmailsService(emails as never);
  const format = {
    language: 'en',
    amount: (value: number, currency: string) => `${value} ${currency}`,
    date: (value?: string | null) => value ?? undefined,
    dateLabel: (value?: string | null) => value ?? undefined,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emails.send.mockResolvedValue(true);
    emails.sendToParty.mockResolvedValue(true);
  });

  const invoice = { userId: 'u1', invoiceNumber: 'R-1', totalGross: '5', currency: 'EUR' };

  it('tells the customer about a payment, with what the caller adds', async () => {
    await service.publishPaymentFailed(invoice as never, { reason: 'refused' });

    const [email] = emails.send.mock.calls[0];

    expect(email).toMatchObject({ eventType: 'payment.failed', userId: 'u1', routing: 'payments', document: invoice });
    expect(email.context(format)).toEqual({ invoiceNumber: 'R-1', amountLabel: '5 EUR', reason: 'refused' });
  });

  it('waits until the invoice has a number', async () => {
    await service.publishPaymentSucceeded({ ...invoice, invoiceNumber: null } as never);

    expect(emails.send).not.toHaveBeenCalled();
  });

  it('asks for the address of the receipts', async () => {
    emails.findCheckoutEmail.mockReturnValue('pay@example.com');

    await expect(service.resolveCheckoutEmail(null)).resolves.toBe('pay@example.com');
  });
});
