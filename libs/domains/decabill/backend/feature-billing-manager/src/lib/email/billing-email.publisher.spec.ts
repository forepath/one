import { BillingEmailPublisher } from './billing-email.publisher';

// A plain copy: the exports of a library cannot be replaced by a spy.
jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({
  __esModule: true,
  ...jest.requireActual('@forepath/decabill/backend/util-tenant-query'),
}));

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

  it.each(['customer_cloud_account', 'customer_dns_account'])(
    'tells the customer about a lock of the %s',
    async (kind) => {
      for (const change of ['locked', 'unlocked'] as const) {
        await publisher.publishCustomerAccountLock(`${kind}.${change}` as 'customer_dns_account.locked', 'user-1', {
          accountName: 'Main',
          providerName: 'Hetzner',
        });

        expect(emailDispatcher.publish).toHaveBeenLastCalledWith(
          expect.objectContaining({
            eventType: `${kind}.${change}`,
            to: 'billing@example.com',
            templateKey: `${kind.replaceAll('_', '-')}-${change}`,
            templateContext: expect.objectContaining({ accountName: 'Main', providerName: 'Hetzner' }),
          }),
        );
      }
    },
  );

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

  it('publishes the Interconnect peering emails with network names only', async () => {
    await publisher.publishInterconnectPeeringChanged('interconnect_peering.accepted', 'user-1', {
      networkName: 'office-mesh',
      peerNetworkName: 'partner-net',
    });

    expect(emailDispatcher.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        eventType: 'interconnect_peering.accepted',
        to: 'billing@example.com',
        templateKey: 'interconnect-peering-accepted',
        templateContext: { recipientName: 'Ada', networkName: 'office-mesh', peerNetworkName: 'partner-net' },
      }),
    );

    await publisher.publishInterconnectPeeringChanged('interconnect_peering.revoked', 'user-1', {
      networkName: 'office-mesh',
      peerNetworkName: null,
    });

    expect(emailDispatcher.publish).toHaveBeenLastCalledWith(
      expect.objectContaining({
        eventType: 'interconnect_peering.revoked',
        templateKey: 'interconnect-peering-revoked',
        templateContext: { recipientName: 'Ada', networkName: 'office-mesh' },
      }),
    );

    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    emailDispatcher.publish.mockClear();
    await publisher.publishInterconnectPeeringChanged('interconnect_peering.revoked', 'user-2', {
      networkName: 'x',
    });
    expect(emailDispatcher.publish).not.toHaveBeenCalled();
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

  describe('documents and signatures', () => {
    const document = {
      id: 'doc-1',
      number: 'DOC-2026-00001',
      title: 'NDA',
      language: 'de',
      message: ' Bitte bis Freitag. ',
      expiresAt: new Date('2027-01-15T00:00:00Z'),
    };

    it('routes customer signature requests via the documents group, in the document language', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        ...profile,
        notificationRouting: { documents: { email: 'legal@example.com', cc: ['ceo@example.com'] } },
      });

      await expect(
        publisher.publishDocumentSignatureRequest({
          document,
          party: { id: 'p-1', kind: 'customer', userId: 'user-1', name: 'Ada Lovelace', email: 'ada@example.com' },
          signingUrl: 'https://console/documents/doc-1/sign',
          personalLink: false,
          senderName: 'Acme GmbH',
        }),
      ).resolves.toBe(true);

      expect(emailDispatcher.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'document.signature_requested',
          to: 'legal@example.com',
          cc: ['ceo@example.com'],
          templateKey: 'document-signature-requested',
          language: 'de',
          correlationId: 'p-1',
          templateContext: expect.objectContaining({
            recipientName: 'Ada',
            documentNumber: 'DOC-2026-00001',
            documentTitle: 'NDA',
            senderName: 'Acme GmbH',
            message: 'Bitte bis Freitag.',
            expiresAtLabel: expect.any(String),
          }),
        }),
      );
    });

    it('sends customer emails to the party email without a documents route', async () => {
      await publisher.publishDocumentSignatureRequest({
        document,
        party: { id: 'p-1', kind: 'customer', userId: 'user-1', name: 'Ada', email: 'ada@example.com' },
        signingUrl: 'u',
        personalLink: false,
        reminder: true,
        senderName: 'Acme',
      });

      expect(emailDispatcher.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'document.signature_reminder',
          to: 'ada@example.com',
          templateKey: 'document-signature-reminder',
        }),
      );
    });

    it('never routes employees, external signers or signing codes', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({
        ...profile,
        notificationRouting: { documents: { email: 'legal@example.com', cc: [] } },
      });

      await publisher.publishDocumentSignatureRequest({
        document,
        party: { id: 'p-2', kind: 'external', name: 'Eve Extern', email: 'eve@example.org' },
        signingUrl: 'https://console/sign/tok',
        personalLink: true,
        senderName: 'Acme',
      });
      await publisher.publishDocumentSigningCode({
        document,
        party: { id: 'p-3', kind: 'customer', userId: 'user-1', name: 'Ada', email: 'ada@example.com' },
        code: '123456',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      });

      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          to: 'eve@example.org',
          templateContext: expect.objectContaining({ recipientName: 'Eve Extern', personalLink: true }),
        }),
      );
      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          eventType: 'document.signing_code',
          to: 'ada@example.com',
          templateKey: 'document-signing-code',
          templateContext: expect.objectContaining({ code: '123456', minutes: 15 }),
        }),
      );
      expect(emailDispatcher.publish.mock.calls[1][0].cc).toBeUndefined();
    });

    it('attaches the final PDF to the completion email and sends closing notices', async () => {
      await publisher.publishDocumentCompleted({
        document,
        party: { id: 'p-2', kind: 'employee', userId: 'emp-1', name: 'Erik Employee', email: 'erik@acme.test' },
        pdfStorageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf',
        documentIdShort: 'a1b2c3d',
        verifyUrl: 'https://console/verify?documentId=a1b2c3d',
      });
      await publisher.publishDocumentClosed('voided', {
        document,
        party: { id: 'p-2', kind: 'external', name: '', email: 'x@example.org' },
        reason: 'Wrong version',
      });

      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          eventType: 'document.completed',
          to: 'erik@acme.test',
          attachments: [
            { storageKey: 't/DOC-2026-00001/DOC-2026-00001-signed.pdf', filename: 'DOC-2026-00001-signed.pdf' },
          ],
          templateContext: expect.objectContaining({ documentId: 'a1b2c3d' }),
        }),
      );
      expect(emailDispatcher.publish).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          eventType: 'document.voided',
          templateKey: 'document-voided',
          templateContext: expect.objectContaining({ reason: 'Wrong version', greetingFallback: true }),
        }),
      );
    });

    it('skips parties without an address', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue(null);

      await expect(
        publisher.publishDocumentClosed('expired', {
          document,
          party: { id: 'p', kind: 'customer', userId: 'user-1', name: 'A', email: '' },
        }),
      ).resolves.toBe(false);
      await expect(
        publisher.publishDocumentSigningCode({
          document,
          party: { id: 'p', kind: 'external', email: '' },
          code: '1',
          expiresAt: new Date(),
        }),
      ).resolves.toBe(false);
      expect(emailDispatcher.publish).not.toHaveBeenCalled();
    });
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
        .spyOn(jest.requireMock('@forepath/decabill/backend/util-tenant-query'), 'getRequiredTenantId')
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

      await routed.publishInterconnectPeeringChanged('interconnect_peering.accepted', 'user-1', { networkName: 'n' });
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

  describe('output language', () => {
    const languages = {
      ofRecord: jest.fn((record: { language?: string | null } | null) => (record?.language === 'de' ? 'de' : 'en')),
      forProfile: jest.fn((p: { language?: string | null } | null) => (p?.language === 'de' ? 'de' : 'en')),
      defaultLanguage: jest.fn(() => 'de'),
    };
    let localized: BillingEmailPublisher;

    beforeEach(() => {
      localized = new BillingEmailPublisher(
        emailDispatcher as never,
        customerProfilesRepository as never,
        usersRepository as never,
        undefined,
        languages as never,
      );
    });

    function lastPublish(): Record<string, unknown> & { templateContext: Record<string, unknown> } {
      return emailDispatcher.publish.mock.calls.at(-1)?.[0];
    }

    it('uses the frozen language of the issued record, not the current profile language', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ ...profile, language: 'en' });

      await localized.publishInvoiceIssued(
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

      await localized.publishOfferArchived(
        { id: 'o1', userId: 'user-1', offerNumber: 'OFF-1', totalGross: 1, currency: 'EUR', language: 'de' } as never,
        'k',
      );
      expect(lastPublish().language).toBe('de');

      await localized.publishDunningNotice(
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

    it('translates the routing group names', async () => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ ...profile, language: 'de' });

      await localized.publishNotificationRoutingChanged('user-1', ['payments', 'sales'] as never, 'old@example.com');

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: { recipientName: 'Ada', groups: ['Zahlungen und Mahnungen', 'Angebote und Bestellungen'] },
        }),
      );
    });

    it('mails the collection agency in the tenant default language', async () => {
      await localized.publishCollectionCaseFile({
        to: 'agency@example.com',
        agencyName: 'Inkasso AG',
        caseNumber: 'CC-1',
        invoiceNumber: 'INV-1',
        claimTotal: 1500,
        currency: 'EUR',
        pdfStorageKey: 'p',
        jsonStorageKey: 'j',
        correlationId: 'c',
      });

      expect(lastPublish()).toEqual(
        expect.objectContaining({
          language: 'de',
          templateContext: expect.objectContaining({ amountLabel: '1.500,00 EUR' }),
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

    it('falls back to English without the language service (legacy records)', async () => {
      await publisher.publishInvoiceIssued({ ...invoice, language: null } as never, 'pdf-key');

      expect(lastPublish().language).toBe('en');
    });
  });
});
