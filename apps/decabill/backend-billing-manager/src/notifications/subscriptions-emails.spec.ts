import { SubscriptionsEmailsService } from '@forepath/decabill/backend';

import { createEmails } from './customer-emails.testing';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

describe('SubscriptionsEmailsService', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new SubscriptionsEmailsService(
    createEmails(emailDispatcher as never, customerProfilesRepository as never, usersRepository as never),
  );
  const profile = {
    email: 'billing@example.com',
    firstName: 'Ada',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    emailDispatcher.publish.mockResolvedValue(undefined);
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);
    usersRepository.findByIdForTenant.mockResolvedValue(null);
  });

  it('publishes renewal reminder', async () => {
    await expect(
      publisher.publishRenewalReminder({ id: 'sub-1', userId: 'user-1' } as never, 'Pro Plan', '2026-09-01'),
    ).resolves.toBe(true);

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'subscription.renewal_reminder',
        templateKey: 'subscription-renewal-reminder',
        to: 'billing@example.com',
        templateContext: {
          recipientName: 'Ada',
          planName: 'Pro Plan',
          renewalDate: '2026-09-01',
          subscriptionId: 'sub-1',
          billInAdvance: false,
        },
      }),
    );
  });

  it('publishes withdrawal confirmation with expiry text', async () => {
    const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000);

    await publisher.publishWithdrawalConfirmation('a@example.com', 'ABC123', expiresAt);

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'withdrawal.confirmation_requested',
        templateKey: 'withdrawal-confirmation',
        to: 'a@example.com',
        templateContext: expect.objectContaining({
          code: 'ABC123',
          expiryText: expect.stringMatching(/hours?$/),
        }),
      }),
    );
  });

  it('publishes subscription canceled email', async () => {
    await publisher.publishSubscriptionCanceled(
      {
        userId: 'user-1',
        cancelEffectiveAt: new Date('2026-10-01'),
      } as never,
      'Pro Plan',
    );

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'subscription.canceled',
        templateKey: 'subscription-canceled',
        templateContext: expect.objectContaining({
          planName: 'Pro Plan',
          effectiveDate: expect.any(String),
        }),
      }),
    );
  });

  it('publishes order confirmation email', async () => {
    await publisher.publishSubscriptionCreated(
      {
        userId: 'user-1',
        number: 'SUB-42',
        currentPeriodEnd: new Date('2026-10-01'),
      } as never,
      'Pro Plan',
      { billInAdvance: true, addons: [{ name: 'Backup', periodPrice: 5.95 }, { name: 'Free' }] },
    );

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'subscription.created',
        templateKey: 'subscription-created',
        templateContext: expect.objectContaining({
          planName: 'Pro Plan',
          subscriptionNumber: 'SUB-42',
          billInAdvance: true,
          periodEndDate: expect.any(String),
          addons: [{ name: 'Backup', periodPrice: '5.95 EUR' }, { name: 'Free' }],
        }),
      }),
    );
  });

  it('shows the setup fee and the first price next to the renewal price', async () => {
    const context = async (startPrices?: object) => {
      emailDispatcher.publish.mockClear();
      await publisher.publishSubscriptionCreated({ userId: 'user-1', number: 'SUB-42' } as never, 'Pro Plan', {
        startPrices,
      });

      return emailDispatcher.publish.mock.calls[0][0].templateContext;
    };

    expect(
      await context({
        setupFee: 11.9,
        firstPrice: 1.19,
        firstPeriodEndsAt: new Date('2027-10-01T12:00:00Z'),
        renewalPrice: 23.8,
      }),
    ).toMatchObject({
      setupFee: '11.90 EUR',
      firstPrice: '1.19 EUR',
      firstPeriodEndDate: expect.any(String),
      renewalPrice: '23.80 EUR',
    });

    const plain = await context();

    expect(plain).not.toHaveProperty('setupFee');
    expect(plain).not.toHaveProperty('firstPrice');
  });

  it('publishes withdrawal completed email', async () => {
    await publisher.publishSubscriptionWithdrawn(
      {
        userId: 'user-1',
        number: 'SUB-42',
        withdrawnAt: new Date('2026-10-01'),
      } as never,
      'Pro Plan',
    );

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'subscription.withdrawn',
        templateKey: 'subscription-withdrawn',
        templateContext: expect.objectContaining({
          planName: 'Pro Plan',
          subscriptionNumber: 'SUB-42',
          withdrawnAt: expect.any(String),
        }),
      }),
    );
  });

  it('skips subscription canceled when recipient is missing', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await publisher.publishSubscriptionCanceled({ userId: 'user-1' } as never, 'Pro Plan');

    expect(emailDispatcher.publish).not.toHaveBeenCalled();
  });

  it('publishes consolidated price-change email with idempotent correlation id', async () => {
    await publisher.publishPriceChangedConsolidated({
      tenantId: 'tenant-a',
      userId: 'user-1',
      runDate: '2026-07-25',
      withdrawalPeriodDays: 14,
      changes: [
        {
          subscriptionNumber: 'SUB-1',
          productName: 'Pro VPS',
          oldNet: 10,
          oldTax: 1.9,
          oldTotal: 11.9,
          newNet: 12,
          newTax: 2.28,
          newTotal: 14.28,
        },
      ],
    });

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'subscription.price_changed',
        templateKey: 'price-change',
        correlationId: 'price-recalc:tenant-a:user-1:2026-07-25',
        to: 'billing@example.com',
        templateContext: expect.objectContaining({
          recipientName: 'Ada',
          withdrawalPeriodDays: 14,
          changes: [
            expect.objectContaining({
              subscriptionNumber: 'SUB-1',
              productName: 'Pro VPS',
              oldNet: '10.00 EUR',
              oldTax: '1.90 EUR',
              oldTotal: '11.90 EUR',
              newNet: '12.00 EUR',
              newTax: '2.28 EUR',
              newTotal: '14.28 EUR',
            }),
          ],
        }),
      }),
    );
  });

  it('formats price changes and addon prices in the subscription currency with its decimals', async () => {
    await publisher.publishPriceChangedConsolidated({
      tenantId: 'tenant-a',
      userId: 'user-1',
      runDate: '2026-07-25',
      withdrawalPeriodDays: 14,
      changes: [
        { productName: 'A', oldNet: 10, oldTax: 0, oldTotal: 10, newNet: 11, newTax: 0, newTotal: 11, currency: 'USD' },
        {
          productName: 'B',
          oldNet: 1500,
          oldTax: 0,
          oldTotal: 1500,
          newNet: 1600,
          newTax: 0,
          newTotal: 1600,
          currency: 'JPY',
        },
      ],
    });

    const changes = (emailDispatcher.publish as jest.Mock).mock.calls[0][0].templateContext.changes;

    expect(changes[0]).toMatchObject({ oldNet: '10.00 USD', newTotal: '11.00 USD' });
    expect(changes[1]).toMatchObject({ oldNet: '1,500 JPY', newTotal: '1,600 JPY' });

    (emailDispatcher.publish as jest.Mock).mockClear();

    await publisher.publishSubscriptionCreated(
      { userId: 'user-1', number: 'SUB-43', currency: 'CHF' } as never,
      'Pro Plan',
      { addons: [{ name: 'Backup', periodPrice: 5.5 }] },
    );

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        templateContext: expect.objectContaining({ addons: [{ name: 'Backup', periodPrice: '5.50 CHF' }] }),
      }),
    );
  });

  it('skips consolidated price-change email when changes are empty', async () => {
    await publisher.publishPriceChangedConsolidated({
      tenantId: 'tenant-a',
      userId: 'user-1',
      runDate: '2026-07-25',
      withdrawalPeriodDays: 14,
      changes: [],
    });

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
    let routed: SubscriptionsEmailsService;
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
      routed = new SubscriptionsEmailsService(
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

    it('never reroutes the SSH access alert', async () => {
      await routed.publishSshAccessGranted({ id: 's1', userId: 'user-1', number: 'SUB-1' } as never, 'Plan', {
        itemId: 'i1',
        grantedAt: new Date(),
      });
      expect(lastPublish()).toEqual(
        expect.objectContaining({ eventType: 'subscription.ssh_access_granted', to: 'main@example.com' }),
      );
      expect(lastPublish()).not.toHaveProperty('cc');
    });

    it('never reroutes the withdrawal code', async () => {
      await routed.publishWithdrawalConfirmation('main@example.com', '123456', new Date(Date.now() + 3600_000));
      expect(lastPublish().to).toBe('main@example.com');
    });
  });

  describe('output language', () => {
    const languages = {
      ofRecord: jest.fn((record: { language?: string | null } | null) => (record?.language === 'de' ? 'de' : 'en')),
      forProfile: jest.fn((p: { language?: string | null } | null) => (p?.language === 'de' ? 'de' : 'en')),
      defaultLanguage: jest.fn(() => 'de'),
    };
    let localized: SubscriptionsEmailsService;

    beforeEach(() => {
      localized = new SubscriptionsEmailsService(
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

    it('uses the profile language for other customer emails and translates the fallback greeting', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ email: 'billing@example.com', language: 'de' });

      await localized.publishSubscriptionCanceled(
        { id: 's1', userId: 'user-1', cancelEffectiveAt: new Date('2026-12-31T12:00:00Z') } as never,
        'Pro',
      );

      expect(languages.forProfile).toHaveBeenCalledWith(expect.objectContaining({ language: 'de' }));
      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: {
            recipientName: 'Kunde',
            greetingFallback: true,
            planName: 'Pro',
            effectiveDate: '31.12.2026',
          },
        }),
      );
    });

    it("sends the withdrawal code in the owner's profile language", async () => {
      await localized.publishWithdrawalConfirmation('a@example.com', 'ABC123', new Date(Date.now() + 3600_000), {
        language: 'de',
      });

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: expect.objectContaining({ expiryText: '1 Stunde' }),
        }),
      );
    });

    it('formats renewal dates in the profile language and leaves the date out when unknown', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ ...profile, language: 'de' });

      await localized.publishRenewalReminder(
        { id: 's1', userId: 'user-1' } as never,
        'Pro',
        new Date('2026-09-01T08:00:00Z'),
        {
          billInAdvance: true,
          periodEndDate: new Date('2026-09-30T08:00:00Z'),
        },
      );
      expect(lastPublish().templateContext).toEqual(
        expect.objectContaining({ renewalDate: '01.09.2026', periodEndDate: '30.09.2026' }),
      );

      await localized.publishRenewalReminder({ id: 's1', userId: 'user-1' } as never, 'Pro', null);
      expect(lastPublish().templateContext).not.toHaveProperty('renewalDate');
    });
  });
});
