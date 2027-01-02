import { InvoicesEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

describe('InvoicesEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new InvoicesEmailsService(
    createEmails(emailDispatcher as never, customerProfilesRepository as never, usersRepository as never),
  );
  const profile = {
    email: 'billing@example.com',
    firstName: 'Ada',
  };
  const invoice = {
    id: 'inv-1',
    userId: 'user-1',
    invoiceNumber: 'INV-1',
    totalGross: 10,
    currency: 'EUR',
    dueDate: new Date('2026-08-01'),
    effortReportStorageKey: null as string | null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailDispatcher.publish.mockResolvedValue(undefined);
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
  });

  it('publishes invoice issued email with attachment refs', async () => {
    await publisher.publishInvoiceIssued(invoice as never, 'pdf-key');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'invoice.issued',
        to: 'billing@example.com',
        templateKey: 'invoice-issued',
        attachments: [{ storageKey: 'pdf-key', filename: 'INV-1.pdf' }],
        templateContext: expect.objectContaining({
          recipientName: 'Ada',
          invoiceNumber: 'INV-1',
          amountLabel: '10.00 EUR',
          dueDateLabel: expect.any(String),
        }),
      }),
    );
  });

  it('includes the effort report attachment when present', async () => {
    await publisher.publishInvoiceIssued({ ...invoice, effortReportStorageKey: 'time-key' } as never, 'pdf-key');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        attachments: [
          { storageKey: 'pdf-key', filename: 'INV-1.pdf' },
          { storageKey: 'time-key', filename: 'effort-report-INV-1.pdf' },
        ],
      }),
    );
  });

  it('skips invoice email without invoice number', async () => {
    await publisher.publishInvoiceIssued({ ...invoice, invoiceNumber: null } as never, 'pdf-key');

    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  it('skips when recipient cannot be resolved', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await publisher.publishInvoiceIssued(invoice as never, 'pdf-key');

    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  it('falls back to user email when profile email is missing', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue({ firstName: 'Ada', email: '  ' });
    usersRepository.findByIdForTenant.mockResolvedValue({ email: 'user@example.com' });

    await publisher.publishInvoiceIssued({ ...invoice, dueDate: 'not-a-date' } as never, 'pdf-key');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        templateContext: expect.not.objectContaining({ dueDateLabel: expect.anything() }),
      }),
    );
  });

  it('publishes void document email', async () => {
    await publisher.publishVoidDocument(invoice as never, 'void-key', 'CN-1');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'invoice.voided',
        templateKey: 'invoice-voided',
        attachments: [{ storageKey: 'void-key', filename: 'CN-1.pdf' }],
        templateContext: {
          recipientName: 'Ada',
          invoiceNumber: 'INV-1',
          creditNoteNumber: 'CN-1',
        },
      }),
    );
  });

  it('skips void document without invoice number or recipient', async () => {
    await publisher.publishVoidDocument({ ...invoice, invoiceNumber: undefined } as never, 'void-key', 'CN-1');
    expect(emailDispatcher.publish).not.toHaveBeenCalled();

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
    await publisher.publishVoidDocument(invoice as never, 'void-key', 'CN-1');
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  it('publishes partial credit document email', async () => {
    await publisher.publishPartialCreditDocument(invoice as never, 'credit-key', 'CN-2', 4.5);

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'invoice.partial_credit_issued',
        templateKey: 'invoice-partial-credit',
        attachments: [{ storageKey: 'credit-key', filename: 'CN-2.pdf' }],
        templateContext: expect.objectContaining({
          creditNoteNumber: 'CN-2',
          creditAmountLabel: '4.50 EUR',
        }),
      }),
    );
  });

  it('skips partial credit without invoice number or recipient', async () => {
    await publisher.publishPartialCreditDocument({ ...invoice, invoiceNumber: '' } as never, 'k', 'CN', 1);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
    await publisher.publishPartialCreditDocument(invoice as never, 'k', 'CN', 1);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  it('uses Customer greeting when firstName is empty', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue({ email: 'billing@example.com', firstName: '  ' });

    await publisher.publishInvoiceIssued({ ...invoice, dueDate: null } as never, 'pdf-key');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        templateContext: expect.objectContaining({ recipientName: 'Customer' }),
      }),
    );
  });

  describe('output language', () => {
    function lastPublish(): Record<string, unknown> & { templateContext: Record<string, unknown> } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0];
    }

    it('falls back to English without the language service (legacy records)', async () => {
      await publisher.publishInvoiceIssued({ ...invoice, language: null } as never, 'pdf-key');

      expect(lastPublish().language).toBe('en');
    });
  });
});
