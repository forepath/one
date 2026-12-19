import { BillingEmailPublisher } from './billing-email.publisher';

describe('BillingEmailPublisher', () => {
  const emailDispatcher = { publish: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const publisher = new BillingEmailPublisher(
    emailDispatcher as never,
    customerProfilesRepository as never,
    usersRepository as never,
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

  it('reports whether the delivery email was queued (true / false)', async () => {
    await expect(publisher.publishInvoiceIssued(invoice as never, 'pdf-key')).resolves.toBe(true);
    await expect(publisher.publishVoidDocument(invoice as never, 'void-key', 'INV-1-CN')).resolves.toBe(true);
    await expect(
      publisher.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR' } as never,
        'k',
      ),
    ).resolves.toBe(true);

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await expect(publisher.publishInvoiceIssued(invoice as never, 'pdf-key')).resolves.toBe(false);
    await expect(publisher.publishVoidDocument(invoice as never, 'void-key', 'INV-1-CN')).resolves.toBe(false);
    await expect(publisher.publishInvoiceIssued({ ...invoice, invoiceNumber: null } as never, 'k')).resolves.toBe(
      false,
    );
  });

  it('publishes offer revoked and expired emails without attachment', async () => {
    const offer = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-2026-00001',
      totalGross: 119,
      currency: 'EUR',
      expiresAt: new Date('2026-12-31T00:00:00Z'),
    };

    await expect(publisher.publishOfferRevoked(offer as never)).resolves.toBe(true);
    await expect(publisher.publishOfferExpired(offer as never)).resolves.toBe(true);

    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        eventType: 'offer.revoked',
        templateKey: 'offer-revoked',
        to: 'billing@example.com',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-2026-00001', amountLabel: '119.00 EUR' }),
      }),
    );
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: 'offer.expired',
        templateKey: 'offer-expired',
        templateContext: expect.objectContaining({ expiresAtLabel: expect.any(String) }),
      }),
    );
    expect(emailDispatcher.publish.mock.calls[0]?.[0]).not.toHaveProperty('attachments');
  });

  it('publishes offer accepted / declined confirmations and reports whether they were queued', async () => {
    const offer = { id: 'offer-1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 119, currency: 'EUR' };

    await expect(publisher.publishOfferAcceptedConfirmation(offer as never)).resolves.toBe(true);
    await expect(publisher.publishOfferDeclinedConfirmation(offer as never)).resolves.toBe(true);
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ eventType: 'offer.accepted', templateKey: 'offer-accepted-confirmation' }),
    );
    expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        eventType: 'offer.declined',
        templateKey: 'offer-declined-confirmation',
        to: 'billing@example.com',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-1', amountLabel: '119.00 EUR' }),
      }),
    );
    expect(emailDispatcher.publish.mock.calls[1]?.[0]).not.toHaveProperty('attachments');

    await expect(
      publisher.publishOfferDeclinedConfirmation({ userId: 'user-1', offerNumber: null } as never),
    ).resolves.toBe(false);
    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    await expect(publisher.publishOfferAcceptedConfirmation({ ...offer, userId: 'user-x' } as never)).resolves.toBe(
      false,
    );
    expect(emailDispatcher.publish).toHaveBeenCalledTimes(2);
  });

  it('attaches the order confirmation PDF to the acceptance confirmation when it is stored', async () => {
    const offer = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-1',
      confirmationNumber: 'OFF-1-OC',
      totalGross: 119,
      currency: 'EUR',
    };

    await expect(
      publisher.publishOfferAcceptedConfirmation(offer as never, 'user-1/offer-1-confirmation.pdf'),
    ).resolves.toBe(true);
    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'offer-accepted-confirmation',
        templateContext: expect.objectContaining({ offerNumber: 'OFF-1', confirmationNumber: 'OFF-1-OC' }),
        attachments: [{ storageKey: 'user-1/offer-1-confirmation.pdf', filename: 'OFF-1-OC.pdf' }],
      }),
    );

    // Without a stored PDF (generation failed) the confirmation email still goes out, without attachment.
    await publisher.publishOfferAcceptedConfirmation(offer as never, null);
    expect(emailDispatcher.publish.mock.calls[1]?.[0]).not.toHaveProperty('attachments');
    expect(emailDispatcher.publish.mock.calls[1]?.[0].templateContext).not.toHaveProperty('confirmationNumber');
  });

  it('skips offer revoked / expired emails without number or recipient', async () => {
    await expect(publisher.publishOfferRevoked({ userId: 'user-1', offerNumber: null } as never)).resolves.toBe(false);

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    await expect(
      publisher.publishOfferExpired({
        userId: 'user-1',
        offerNumber: 'OFF-1',
        totalGross: 1,
        currency: 'EUR',
      } as never),
    ).resolves.toBe(false);
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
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

  it('uses Customer greeting when firstName is empty', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue({ email: 'billing@example.com', firstName: '  ' });

    await publisher.publishInvoiceIssued({ ...invoice, dueDate: null } as never, 'pdf-key');

    expect(emailDispatcher.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        templateContext: expect.objectContaining({ recipientName: 'Customer' }),
      }),
    );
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
    expect(changes[1]).toMatchObject({ oldNet: '1500 JPY', newTotal: '1600 JPY' });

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
    let routed: BillingEmailPublisher;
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
        .spyOn(jest.requireActual('../utils/tenant-query.utils'), 'getRequiredTenantId')
        .mockImplementation(tenantRequired);
      queryBuilder.getMany.mockResolvedValue([]);
      customerProfilesRepository.findByUserId.mockResolvedValue(routedProfile);
      routed = new BillingEmailPublisher(
        emailDispatcher as never,
        customerProfilesRepository as never,
        usersRepository as never,
        dataSource as never,
      );
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    function lastPublish(): { to: string; cc?: string[] } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0] as { to: string; cc?: string[] };
    }

    it('sends each group to its route, with carbon copies (deduplicated, never the recipient)', async () => {
      await routed.publishInvoiceIssued(invoice as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'ap@example.com', cc: ['controller@example.com'] }));

      await routed.publishPaymentFailed(invoice as never);
      expect(lastPublish().to).toBe('treasury@example.com');
      expect(lastPublish()).not.toHaveProperty('cc');

      await routed.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR' } as never,
        'k',
      );
      expect(lastPublish().to).toBe('purchasing@example.com');

      await routed.publishSubscriptionCanceled({ id: 's1', userId: 'user-1' } as never, 'Plan');
      expect(lastPublish().to).toBe('legal@example.com');

      await routed.publishAddonActivated({ id: 's1', userId: 'user-1' } as never, 'Plan', 'Backup');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'ops@example.com', cc: ['oncall@example.com'] }));
    });

    it('falls back to the profile email for groups without a route, then to the login email', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        email: 'main@example.com',
        notificationRouting: { invoicing: { email: 'ap@example.com', cc: [] } },
      });
      await routed.publishSubscriptionCanceled({ id: 's1', userId: 'user-1' } as never, 'Plan');
      expect(lastPublish().to).toBe('main@example.com');

      customerProfilesRepository.findByUserId.mockResolvedValue({ email: '', notificationRouting: null });
      usersRepository.findByIdForTenant.mockResolvedValue({ email: 'login@example.com' });
      await routed.publishInvoiceIssued(invoice as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'login@example.com' }));
      expect(lastPublish()).not.toHaveProperty('cc');
    });

    it('prefers the route of a reference on the invoice (order before contract) over the profile route', async () => {
      queryBuilder.getMany.mockResolvedValue([
        { kind: 'contract', value: 'C-1', notificationRoute: { email: 'contract@example.com', cc: [] } },
        { kind: 'order', value: 'po-77', notificationRoute: { email: 'po@example.com', cc: ['buyer@example.com'] } },
      ]);
      const referenced = { ...invoice, customerOrderReference: 'PO-77', customerContractReference: 'C-1' };

      await routed.publishInvoiceIssued(referenced as never, 'pdf-key');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'po@example.com', cc: ['buyer@example.com'] }));

      await routed.publishDunningNotice(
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
      await routed.publishOfferAcceptedConfirmation({
        id: 'o1',
        userId: 'user-1',
        offerNumber: 'OFF-1',
        totalGross: 1,
        currency: 'EUR',
        customerOrderReference: 'PO-77',
      } as never);
      expect(lastPublish().to).toBe('purchasing@example.com');

      queryBuilder.getMany.mockRejectedValue(new Error('db down'));
      await routed.publishInvoiceIssued({ ...invoice, customerOrderReference: 'PO-77' } as never, 'pdf-key');
      expect(lastPublish().to).toBe('ap@example.com');
    });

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

    it('hands the payments route to the checkout, else the profile email', async () => {
      await expect(routed.resolveCheckoutEmail(routedProfile as never)).resolves.toBe('treasury@example.com');
      await expect(routed.resolveCheckoutEmail({ email: 'main@example.com' } as never)).resolves.toBe(
        'main@example.com',
      );
      await expect(routed.resolveCheckoutEmail(null)).resolves.toBeUndefined();
    });

    it('copies the routing change notice to the account email when it differs', async () => {
      usersRepository.findByIdForTenant.mockResolvedValue({ email: 'login@example.com' });
      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, 'old@example.com');
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'old@example.com', cc: ['login@example.com'] }));

      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, 'LOGIN@example.com');
      expect(lastPublish()).not.toHaveProperty('cc');

      customerProfilesRepository.findByUserId.mockResolvedValue(null);
      await routed.publishNotificationRoutingChanged('user-1', ['payments'] as never, null);
      expect(lastPublish()).toEqual(expect.objectContaining({ to: 'login@example.com' }));
    });

    it('sends the routing change notice to the previous profile email, naming groups only', async () => {
      await expect(
        routed.publishNotificationRoutingChanged('user-1', ['invoicing'] as never, 'old@example.com'),
      ).resolves.toBe(true);

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          eventType: 'customer_profile.notification_routing_changed',
          templateKey: 'notification-routing-changed',
          to: 'old@example.com',
          templateContext: { recipientName: 'Ada', groups: ['Invoices and credit notes'] },
        }),
      );
      expect(lastPublish()).not.toHaveProperty('cc');
    });
  });
});
