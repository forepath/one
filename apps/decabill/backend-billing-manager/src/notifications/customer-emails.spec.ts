import type { CustomerEmailsApi } from '@decabill/notifications-api';
import {
  DnsEmailsService,
  DunningEmailsService,
  InvoicesEmailsService,
  OffersEmailsService,
  PaymentsEmailsService,
  SubscriptionsEmailsService,
} from '@forepath/decabill/backend';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import { createEmails } from './customer-emails.testing';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

const createServices = (api: CustomerEmailsApi<OutputLanguage>) => ({
  dns: new DnsEmailsService(api),
  invoices: new InvoicesEmailsService(api),
  offers: new OffersEmailsService(api),
  payments: new PaymentsEmailsService(api),
  subscriptions: new SubscriptionsEmailsService(api),
  dunning: new DunningEmailsService(api),
});

describe('emails to customers', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = createServices(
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

  it('reports whether the delivery email was queued (true / false)', async () => {
    await expect(publisher.invoices.publishInvoiceIssued(invoice as never, 'pdf-key')).resolves.toBe(true);
    await expect(publisher.invoices.publishVoidDocument(invoice as never, 'void-key', 'INV-1-CN')).resolves.toBe(true);
    await expect(
      publisher.offers.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR' } as never,
        'k',
      ),
    ).resolves.toBe(true);

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await expect(publisher.invoices.publishInvoiceIssued(invoice as never, 'pdf-key')).resolves.toBe(false);
    await expect(publisher.invoices.publishVoidDocument(invoice as never, 'void-key', 'INV-1-CN')).resolves.toBe(false);
    await expect(
      publisher.invoices.publishInvoiceIssued({ ...invoice, invoiceNumber: null } as never, 'k'),
    ).resolves.toBe(false);
  });

  describe('custom notification routing', () => {
    const tenantRequired = () => 'tenant-a';
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    };
    const dataSource = { getRepository: jest.fn(() => ({ createQueryBuilder: () => queryBuilder })) };
    let routed: ReturnType<typeof createServices>;
    const routedProfile = {
      email: 'main@example.com',
      firstName: 'Ada',
      notificationRouting: {
        invoicing: { email: 'ap@example.com', cc: ['controller@example.com', 'AP@example.com'] },
        payments: { email: 'treasury@example.com', cc: [] },
        sales: { email: 'purchasing@example.com', cc: [] },
        contracts: { email: 'legal@example.com', cc: [] },
        service: { email: 'ops@example.com', cc: ['oncall@example.com'] },
      },
    };

    beforeEach(() => {
      jest
        .spyOn(jest.requireMock('@forepath/decabill/backend/util-tenant-query'), 'getRequiredTenantId')
        .mockImplementation(tenantRequired);
      queryBuilder.getMany.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue(routedProfile);
      routed = createServices(
        createEmails(
          emailDispatcher as never,
          customerProfilesRepository as never,
          usersRepository as never,
          dataSource.getRepository() as never,
        ),
      );
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function lastPublish(): { to: string; cc?: string[] } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0] as { to: string; cc?: string[] };
    }

    it('sends each group to its route, with carbon copies (deduplicated, never the recipient)', async () => {
      await routed.invoices.publishInvoiceIssued(invoice as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'ap@example.com', cc: ['controller@example.com'] }));

      await routed.payments.publishPaymentFailed(invoice as never);
      expect(lastPublish().to).toBe('treasury@example.com');
      expect(lastPublish()).not.toHaveProperty('cc');

      await routed.offers.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR' } as never,
        'k',
      );
      expect(lastPublish().to).toBe('purchasing@example.com');

      await routed.subscriptions.publishSubscriptionCanceled({ id: 's1', userId: 'user-1' } as never, 'Plan');
      expect(lastPublish().to).toBe('legal@example.com');

      await routed.subscriptions.publishAddonActivated({ id: 's1', userId: 'user-1' } as never, 'Plan', 'Backup');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'ops@example.com', cc: ['oncall@example.com'] }));
    });

    it('falls back to the profile email for groups without a route, then to the login email', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        email: 'main@example.com',
        notificationRouting: { invoicing: { email: 'ap@example.com', cc: [] } },
      });
      await routed.subscriptions.publishSubscriptionCanceled({ id: 's1', userId: 'user-1' } as never, 'Plan');
      expect(lastPublish().to).toBe('main@example.com');

      customerProfilesRepository.findByUserId.mockResolvedValue({ email: '', notificationRouting: null });
      usersRepository.findByIdForTenant.mockResolvedValue({ email: 'login@example.com' });
      await routed.invoices.publishInvoiceIssued(invoice as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'login@example.com' }));
      expect(lastPublish()).not.toHaveProperty('cc');
    });

    it('prefers the route of a reference on the invoice (order before contract) over the profile route', async () => {
      queryBuilder.getMany.mockResolvedValue([
        { kind: 'contract', value: 'C-1', notificationRoute: { email: 'contract@example.com', cc: [] } },
        { kind: 'order', value: 'po-77', notificationRoute: { email: 'po@example.com', cc: ['buyer@example.com'] } },
      ]);
      const referenced = { ...invoice, customerOrderReference: 'PO-77', customerContractReference: 'C-1' };

      await routed.invoices.publishInvoiceIssued(referenced as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'po@example.com', cc: ['buyer@example.com'] }));

      await routed.dunning.publishDunningNotice(
        { id: 'n1', userId: 'user-1', number: 'DUN-1', levelName: 'Reminder', totalDue: 1, currency: 'EUR' } as never,
        referenced as never,
        'k',
      );
      expect(lastPublish().to).toBe('po@example.com');
    });

    it('ignores reference routes for emails that are not invoice based, and on lookup errors', async () => {
      queryBuilder.getMany.mockResolvedValue([
        { kind: 'order', value: 'PO-77', notificationRoute: { email: 'po@example.com', cc: [] } },
      ]);
      await routed.offers.publishOfferAcceptedConfirmation({
        id: 'o1',
        userId: 'user-1',
        offerNumber: 'OFF-1',
        totalGross: 1,
        currency: 'EUR',
        customerOrderReference: 'PO-77',
      } as never);
      expect(lastPublish().to).toBe('purchasing@example.com');

      queryBuilder.getMany.mockRejectedValue(new Error('db down'));
      await routed.invoices.publishInvoiceIssued({ ...invoice, customerOrderReference: 'PO-77' } as never, 'pdf-key');
      expect(lastPublish().to).toBe('ap@example.com');
    });
  });

  describe('output language', () => {
    const languages = {
      ofRecord: jest.fn((record: { language?: string | null } | null) => (record?.language === 'de' ? 'de' : 'en')),
      forProfile: jest.fn((p: { language?: string | null } | null) => (p?.language === 'de' ? 'de' : 'en')),
      defaultLanguage: jest.fn(() => 'de'),
    };
    let localized: ReturnType<typeof createServices>;

    beforeEach(() => {
      localized = createServices(
        createEmails(
          emailDispatcher as never,
          customerProfilesRepository as never,
          usersRepository as never,
          undefined,
          languages as never,
        ),
      );
    });

    function lastPublish(): Record<string, unknown> & { templateContext: Record<string, unknown> } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0];
    }

    it('uses the frozen language of the issued record, not the current profile language', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ ...profile, language: 'en' });

      await localized.invoices.publishInvoiceIssued(
        { ...invoice, totalGross: 1234.5, dueDate: new Date('2026-08-01T00:00:00Z'), language: 'de' } as never,
        'pdf-key',
      );

      expect(languages.ofRecord).toHaveBeenCalledWith(expect.objectContaining({ invoiceNumber: 'INV-1' }));
      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: expect.objectContaining({ amountLabel: '1.234,50 EUR', dueDateLabel: '01.08.2026' }),
        }),
      );

      await localized.offers.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR', language: 'de' } as never,
        'k',
      );
      expect(lastPublish().language).toBe('de');

      await localized.dunning.publishDunningNotice(
        {
          id: 'n1',
          userId: 'user-1',
          number: 'DUN-1',
          levelName: 'Mahnung',
          totalDue: 1,
          chargesOpen: 0,
          currency: 'EUR',
          deadline: '2026-09-01',
          language: 'de',
        } as never,
        invoice as never,
        'k',
      );
      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: expect.objectContaining({ deadlineLabel: '01.09.2026' }),
        }),
      );
    });
  });
});
