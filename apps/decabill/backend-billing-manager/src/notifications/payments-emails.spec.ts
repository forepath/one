import { PaymentsEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

describe('PaymentsEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new PaymentsEmailsService(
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

  it('publishes payment succeeded and failed emails', async () => {
    await publisher.publishPaymentSucceeded(invoice as never, { processor: 'stripe' });
    await publisher.publishPaymentFailed(invoice as never);

    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: 'payment.succeeded',
        templateKey: 'payment-succeeded',
        templateContext: expect.objectContaining({ processor: 'stripe' }),
      }),
    );
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: 'payment.failed',
        templateKey: 'payment-failed',
      }),
    );
  });

  it('skips payment emails without invoice number or recipient', async () => {
    await publisher.publishPaymentSucceeded({ ...invoice, invoiceNumber: null } as never);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
    await publisher.publishPaymentFailed(invoice as never);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  describe('custom notification routing', () => {
    const tenantRequired = () => 'tenant-a';
    const queryBuilder = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    };
    const dataSource = { getRepository: jest.fn(() => ({ createQueryBuilder: () => queryBuilder })) };
    let routed: PaymentsEmailsService;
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
      routed = new PaymentsEmailsService(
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

    it('hands the payments route to the checkout, else the profile email', async () => {
      await expect(routed.resolveCheckoutEmail(routedProfile as never)).resolves.toBe('treasury@example.com');
      await expect(routed.resolveCheckoutEmail({ email: 'main@example.com' } as never)).resolves.toBe(
        'main@example.com',
      );
      await expect(routed.resolveCheckoutEmail(null)).resolves.toBeUndefined();
    });
  });
});
