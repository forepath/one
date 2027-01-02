import { InvoicesEmailsService } from './invoices-emails.service';

describe('InvoicesEmailsService', () => {
  const emails = { send: jest.fn(), sendToParty: jest.fn(), findCheckoutEmail: jest.fn() };
  const service = new InvoicesEmailsService(emails as never);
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

  const invoice = { userId: 'u1', invoiceNumber: 'R-1', totalGross: '5', currency: 'EUR', dueDate: '2027-02-01' };

  it('sends the invoice with its effort report', async () => {
    await service.publishInvoiceIssued({ ...invoice, effortReportStorageKey: 'effort' } as never, 'key');
    const [email] = emails.send.mock.calls[0];

    expect(email).toMatchObject({ eventType: 'invoice.issued', userId: 'u1', templateKey: 'invoice-issued' });
    expect(email.attachments).toEqual([
      { storageKey: 'key', filename: 'R-1.pdf' },
      { storageKey: 'effort', filename: 'effort-report-R-1.pdf' },
    ]);
    expect(email.context(format)).toEqual({ invoiceNumber: 'R-1', amountLabel: '5 EUR', dueDateLabel: '2027-02-01' });
  });

  it('sends nothing for a draft', async () => {
    await expect(service.publishInvoiceIssued({ ...invoice, invoiceNumber: null } as never, 'key')).resolves.toBe(
      false,
    );
    expect(emails.send).not.toHaveBeenCalled();
  });
});
