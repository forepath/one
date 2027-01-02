import { DeliveryTermsCode } from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

import { DocumentTermsStub } from '../../testing/document-terms.testing';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';

import { OfferInvoicingConfigService } from './offer-invoicing-config.service';
import { OffersAdminService } from './offers-admin.service';

describe('OffersAdminService', () => {
  const offersRepository = {
    findAllForAdmin: jest.fn(),
    findByIdOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const offerLineItemsRepository = {
    deleteByOfferId: jest.fn(),
    createMany: jest.fn(),
    findByOfferId: jest.fn(),
  };
  const usersRepository = {
    findByIdForTenant: jest.fn(),
  };
  const taxCalculationService = {
    computeLines: jest.fn().mockReturnValue({
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      resolvedTaxRate: 19,
      lines: [
        {
          description: 'Consulting',
          quantity: 1,
          unitPriceNet: 100,
          taxCategory: 'standard',
          taxRate: 19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
        },
      ],
    }),
  };
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: {
        taxMode: 'domestic_vat',
        taxCountryCode: 'DE',
        invoiceNote: null,
        einvoiceTaxCategoryCode: 'S',
        issuerIsInEu: true,
        chargeVat: true,
      },
      forceChargeNonEuIssuerEuB2b: false,
      buyerVatId: null,
      buyerCountry: 'DE',
      buyerCustomerType: 'consumer',
      issuerCountry: 'DE',
    }),
  };
  const auditLog = { log: jest.fn() };
  const subscriptionOrderPreparationService = {
    assertOfferable: jest.fn(),
    prepareForUser: jest.fn(),
    customerCloudModeOf: jest.fn(async () => 'prohibited'),
    assertRecommendedCloudAccount: jest.fn(async () => null),
    priceInCurrency: jest.fn(),
    startPricesForOffer: jest.fn(async () => null),
  };
  const offerArchiveService = { archive: jest.fn(), getPdfBuffer: jest.fn() };
  const billingNotificationPublisher = { publishOffer: jest.fn(), publishOfferDeleted: jest.fn() };
  const billingSearchIndexService = { scheduleUpsert: jest.fn() };
  const service = new OffersAdminService(
    offersRepository as never,
    offerLineItemsRepository as never,
    usersRepository as never,
    taxCalculationService as never,
    invoiceTaxContextService as never,
    auditLog as never,
    subscriptionOrderPreparationService as never,
    offerArchiveService as never,
    billingNotificationPublisher as never,
    billingSearchIndexService as never,
    new DocumentTermsStub(),
    { findByIds: jest.fn().mockResolvedValue([]) } as never,
    new OfferInvoicingConfigService(),
  );

  beforeEach(() => {
    jest.clearAllMocks();
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    offersRepository.create.mockResolvedValue({
      id: 'offer-1',
      userId: 'user-1',
      status: OfferStatus.DRAFT,
      currency: 'EUR',
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      billToOpenPositions: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    offersRepository.findByIdOrThrow.mockResolvedValue({
      id: 'offer-1',
      userId: 'user-1',
      status: OfferStatus.DRAFT,
      currency: 'EUR',
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      billToOpenPositions: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      lineItems: [
        {
          id: 'line-1',
          position: 0,
          lineType: OfferLineType.STANDARD,
          description: 'Consulting',
          quantity: 1,
          unitLabel: null,
          unitPriceNet: 100,
          taxCategory: 'standard',
          taxRate: 19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
          fulfillmentStatus: 'pending',
        },
      ],
    });
  });

  it('rejects plan template lines and open-position billing for non-EUR offers (400, nothing prepared)', async () => {
    await expect(
      service.create({
        userId: 'user-1',
        currency: 'USD',
        lineItems: [
          { lineType: OfferLineType.PLAN_TEMPLATE, payload: { description: 'Cloud', planId: 'plan-1' } },
        ] as never,
      }),
    ).rejects.toThrow(/Plan template lines are only supported for offers in the customer's billing currency \(EUR\)/);
    await expect(
      service.create({
        userId: 'user-1',
        currency: 'USD',
        billToOpenPositions: true,
        lineItems: [{ lineType: OfferLineType.STANDARD, payload: { description: 'X', quantity: 1, unitPriceNet: 1 } }],
      }),
    ).rejects.toThrow(/open positions/);
    expect(subscriptionOrderPreparationService.prepareForUser).not.toHaveBeenCalled();
    expect(offersRepository.create).not.toHaveBeenCalled();
  });

  it('prices plan template lines in the offer currency when it is the customer billing currency', async () => {
    const orderPeriodNet = jest.fn();
    const usdSnapshot = { totalPrice: 12.3, grandTotal: 14.3, currency: 'USD', periodUnitPriceNet: 14.3 };

    subscriptionOrderPreparationService.priceInCurrency.mockResolvedValue({
      pricingSnapshot: usdSnapshot,
      periodUnitPriceNet: 14.3,
      periodTotalPrice: 14.64,
    });
    const usdService = new OffersAdminService(
      offersRepository as never,
      offerLineItemsRepository as never,
      usersRepository as never,
      taxCalculationService as never,
      invoiceTaxContextService as never,
      auditLog as never,
      subscriptionOrderPreparationService as never,
      offerArchiveService as never,
      billingNotificationPublisher as never,
      billingSearchIndexService as never,
      new DocumentTermsStub(),
      { findByIds: jest.fn().mockResolvedValue([]) } as never,
      new OfferInvoicingConfigService(),
      undefined,
      undefined,
      undefined,
      undefined,
      { resolve: jest.fn().mockResolvedValue('USD') } as never,
      { orderPeriodNet } as never,
    );
    const plan = { id: 'plan-1', name: 'Cloud', taxCategory: 'standard' };

    subscriptionOrderPreparationService.prepareForUser.mockResolvedValue({
      plan,
      planName: 'Cloud',
      unitLabel: 'month',
      periodUnitPriceNet: 13,
      periodTotalPrice: 15.47,
      effectiveConfig: { serverType: 'cx22' },
      selectedAddons: [],
      addonIds: [],
      pricingSnapshot: { totalPrice: 13 },
      availabilityCheckedAt: null,
    });

    await usdService.create({
      userId: 'user-1',
      currency: 'USD',
      lineItems: [
        {
          lineType: OfferLineType.PLAN_TEMPLATE,
          payload: { description: 'Cloud', planId: 'plan-1', setupFeeNet: 0, firstPeriodNet: 5 },
        },
      ] as never,
    });

    expect(subscriptionOrderPreparationService.priceInCurrency).toHaveBeenCalledWith(
      expect.objectContaining({ plan }),
      'user-1',
      'USD',
    );
    expect(orderPeriodNet).not.toHaveBeenCalled();
    expect(taxCalculationService.computeLines).toHaveBeenCalledWith(
      [expect.objectContaining({ unitPriceNet: 14.3 })],
      expect.anything(),
    );
    expect(offerLineItemsRepository.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        pricingSnapshot: { ...usdSnapshot, negotiatedStartPrices: { setupFeeNet: 0, firstPeriodNet: 5 } },
      }),
    ]);
  });

  it('creates a draft offer with a standard line', async () => {
    const result = await service.create(
      {
        userId: 'user-1',
        currency: 'EUR',
        lineItems: [
          {
            lineType: OfferLineType.STANDARD,
            payload: {
              description: 'Consulting',
              quantity: 1,
              unitPriceNet: 100,
            },
          },
        ],
      },
      'admin-1',
    );

    expect(offersRepository.create).toHaveBeenCalled();
    expect(offerLineItemsRepository.createMany).toHaveBeenCalled();
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'offer.create',
        userId: 'user-1',
      }),
    );
    expect(result.id).toBe('offer-1');
    expect(result.lineItems).toHaveLength(1);
    expect(result).toEqual(expect.objectContaining({ canPreview: false, canDownload: false }));
  });

  it('stores normalized payment / delivery terms on the draft and returns stored + effective terms', async () => {
    const result = await service.create(
      {
        userId: 'user-1',
        paymentDueDays: 30,
        deliveryTermsCode: DeliveryTermsCode.DAP,
        deliveryTermsPlace: '  Berlin  ',
        deliveryTermsText: 'dropped for Incoterms',
        lineItems: [
          { lineType: OfferLineType.STANDARD, payload: { description: 'Consulting', quantity: 1, unitPriceNet: 100 } },
        ],
      },
      'admin-1',
    );

    expect(offersRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentDueDays: 30,
        deliveryTermsCode: DeliveryTermsCode.DAP,
        deliveryTermsPlace: 'Berlin',
        deliveryTermsText: null,
      }),
    );
    expect(result).toEqual(
      expect.objectContaining({
        paymentDueDays: null,
        deliveryTermsCode: null,
        effectiveDocumentTerms: {
          paymentDueDays: 14,
          deliveryTermsCode: null,
          deliveryTermsPlace: null,
          deliveryTermsText: null,
        },
      }),
    );
  });

  it('stores the normalized document note on the draft and returns it', async () => {
    const result = await service.create(
      {
        userId: 'user-1',
        note: '  Valid for 30 days\u0000 ',
        lineItems: [
          { lineType: OfferLineType.STANDARD, payload: { description: 'Consulting', quantity: 1, unitPriceNet: 100 } },
        ],
      },
      'admin-1',
    );

    expect(offersRepository.create).toHaveBeenCalledWith(expect.objectContaining({ note: 'Valid for 30 days' }));
    expect(result.note).toBeNull();
  });

  it('clears the note when the draft is saved without one', async () => {
    await service.create(
      {
        userId: 'user-1',
        note: '   ',
        lineItems: [
          { lineType: OfferLineType.STANDARD, payload: { description: 'Consulting', quantity: 1, unitPriceNet: 100 } },
        ],
      },
      'admin-1',
    );

    expect(offersRepository.create).toHaveBeenCalledWith(expect.objectContaining({ note: null }));
  });

  it('rejects custom delivery terms without text', async () => {
    await expect(
      service.create({
        userId: 'user-1',
        deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        lineItems: [
          { lineType: OfferLineType.STANDARD, payload: { description: 'Consulting', quantity: 1, unitPriceNet: 100 } },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(offersRepository.create).not.toHaveBeenCalled();
  });

  it('serves the stored PDF of a sent offer and flags it previewable / downloadable', async () => {
    const sent = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-1',
      status: OfferStatus.ARCHIVED,
      pdfStorageKey: 'user-1/offer-1.pdf',
      currency: 'EUR',
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      billToOpenPositions: false,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      lineItems: [],
    };

    offersRepository.findByIdOrThrow.mockResolvedValue(sent);
    offerArchiveService.getPdfBuffer.mockResolvedValue(Buffer.from('%PDF'));

    await expect(service.readPdf('offer-1')).resolves.toEqual({ buffer: Buffer.from('%PDF'), filename: 'OFF-1.pdf' });
    expect(offerArchiveService.getPdfBuffer).toHaveBeenCalledWith(sent);
    await expect(service.get('offer-1')).resolves.toEqual(
      expect.objectContaining({ canPreview: true, canDownload: true }),
    );
  });

  it('publishes offer.deleted with identifiers only when a draft is deleted', async () => {
    offersRepository.findByIdOrThrow.mockResolvedValueOnce({
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: null,
      status: OfferStatus.DRAFT,
    });

    await service.delete('offer-1', 'admin-1');

    expect(offersRepository.delete).toHaveBeenCalledWith('offer-1');
    expect(billingNotificationPublisher.publishOfferDeleted).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'offer-1', userId: 'user-1' }),
    );
  });
});

describe('OffersAdminService revoke / expiry notifications', () => {
  let stored: Record<string, unknown>;
  const offersRepository = {
    findByIdOrThrow: jest.fn(async () => stored),
    update: jest.fn(async (_id: string, patch: Record<string, unknown>) => {
      stored = { ...stored, ...patch };

      return stored;
    }),
  };
  const billingEmailPublisher = { publishOfferRevoked: jest.fn(), publishOfferExpired: jest.fn() };
  const auditLog = { log: jest.fn() };
  const offerArchiveService = {
    archive: jest.fn(),
    markSent: jest.fn(),
    afterDelivery: jest.fn(async () => ({ id: 'offer-1' })),
  };
  const offerResponseService = { accept: jest.fn(), decline: jest.fn() };
  const output = { sendDocument: jest.fn(async () => ({ id: 'job-1' })) };
  const service = new OffersAdminService(
    offersRepository as never,
    { findByOfferId: jest.fn().mockResolvedValue([]) } as never,
    { findByIdForTenant: jest.fn().mockResolvedValue({ id: 'user-1', email: 'user@example.com' }) } as never,
    {} as never,
    {} as never,
    auditLog as never,
    {} as never,
    offerArchiveService as never,
    { publishOffer: jest.fn() } as never,
    { scheduleUpsert: jest.fn() } as never,
    new DocumentTermsStub(),
    { findByIds: jest.fn().mockResolvedValue([]) } as never,
    new OfferInvoicingConfigService(),
    undefined,
    billingEmailPublisher as never,
    offerResponseService as never,
    output as never,
  );
  const offer = (patch: Record<string, unknown> = {}) => ({
    id: 'offer-1',
    userId: 'user-1',
    offerNumber: 'OFF-2026-00001',
    status: OfferStatus.ARCHIVED,
    currency: 'EUR',
    totalGross: 119,
    subtotalNet: 100,
    taxTotal: 19,
    billToOpenPositions: false,
    sentAt: new Date('2026-01-01T00:00:00Z'),
    notifyOnExpiry: true,
    expiresAt: new Date('2026-02-01T00:00:00Z'),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    lineItems: [],
    ...patch,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    billingEmailPublisher.publishOfferRevoked.mockResolvedValue(true);
    billingEmailPublisher.publishOfferExpired.mockResolvedValue(true);
  });

  it('emails the customer when a sent offer is revoked (default)', async () => {
    stored = offer();

    await service.revoke('offer-1', 'admin-1');

    expect(billingEmailPublisher.publishOfferRevoked).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'offer-1', status: OfferStatus.REVOKED }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({
        process: 'offer.revoke',
        context: expect.objectContaining({ customerNotified: true }),
      }),
    );
  });

  it('suppresses the revoke email when notifyCustomer is false', async () => {
    stored = offer();

    await service.revoke('offer-1', 'admin-1', { notifyCustomer: false });

    expect(billingEmailPublisher.publishOfferRevoked).not.toHaveBeenCalled();
  });

  it('emails about revoking an archived offer that was not emailed yet when asked (like a void)', async () => {
    stored = offer({ sentAt: null, expiresAt: null });

    await service.revoke('offer-1', 'admin-1', { notifyCustomer: true });

    expect(billingEmailPublisher.publishOfferRevoked).toHaveBeenCalledTimes(1);
  });

  it('never emails about revoking a draft', async () => {
    stored = offer({ status: OfferStatus.DRAFT, sentAt: null });

    await service.revoke('offer-1', 'admin-1', { notifyCustomer: true });

    expect(billingEmailPublisher.publishOfferRevoked).not.toHaveBeenCalled();
  });

  it('emails the customer when a sent offer expires and the expiry email was chosen', async () => {
    stored = offer();

    await service.expireOffer('offer-1');

    expect(offersRepository.update).toHaveBeenCalledWith(
      'offer-1',
      expect.objectContaining({ status: OfferStatus.EXPIRED }),
    );
    expect(billingEmailPublisher.publishOfferExpired).toHaveBeenCalledTimes(1);
  });

  it('does not email on expiry when the expiry email was not chosen', async () => {
    stored = offer({ notifyOnExpiry: false });

    await service.expireOffer('offer-1');

    expect(billingEmailPublisher.publishOfferExpired).not.toHaveBeenCalled();
  });

  it('emails on expiry for an offer that was not emailed yet when the expiry email was chosen', async () => {
    stored = offer({ sentAt: null, notifyOnExpiry: true });

    await service.expireOffer('offer-1');

    expect(billingEmailPublisher.publishOfferExpired).toHaveBeenCalledTimes(1);
  });

  it('does not expire (or email about) offers that are no longer archived', async () => {
    stored = offer({ status: OfferStatus.ACCEPTED });

    await service.expireOffer('offer-1');

    expect(offersRepository.update).not.toHaveBeenCalled();
    expect(billingEmailPublisher.publishOfferExpired).not.toHaveBeenCalled();
  });

  it('passes the archive options through and spools sends (email / letter) and delegates mark-sent', async () => {
    await service.archive('offer-1', 'admin-1', { notifyCustomer: false, notifyOnExpiry: false });

    expect(offerArchiveService.archive).toHaveBeenCalledWith('offer-1', 'admin-1', {
      notifyCustomer: false,
      notifyOnExpiry: false,
    });

    await expect(service.send('offer-1', 'admin-1')).resolves.toEqual(
      expect.objectContaining({ id: 'offer-1', spoolJobId: 'job-1' }),
    );
    await service.sendLetter('offer-1', 'admin-1');
    await service.markSent('offer-1', 'admin-1', { sentAt: '2026-11-20' });

    expect(output.sendDocument).toHaveBeenNthCalledWith(1, {
      documentType: 'offer',
      documentId: 'offer-1',
      channel: 'email',
      adminUserId: 'admin-1',
    });
    expect(output.sendDocument).toHaveBeenNthCalledWith(2, {
      documentType: 'offer',
      documentId: 'offer-1',
      channel: 'letter',
      adminUserId: 'admin-1',
    });
    expect(offerArchiveService.markSent).toHaveBeenCalledWith('offer-1', 'admin-1', { sentAt: '2026-11-20' });
  });

  it('refuses to archive or send a stored non-EUR offer that bills to open positions', async () => {
    stored = offer({ status: OfferStatus.DRAFT, currency: 'USD', billToOpenPositions: true });

    await expect(service.archive('offer-1', 'admin-1')).rejects.toThrow(/open positions/);
    await expect(service.send('offer-1', 'admin-1')).rejects.toThrow(/open positions/);
    expect(offerArchiveService.archive).not.toHaveBeenCalled();
    expect(output.sendDocument).not.toHaveBeenCalled();
  });

  it('records accept / decline through the shared response service as the admin (tenant-scoped lookup first)', async () => {
    stored = offer({ sentAt: null, expiresAt: null });

    const accepted = await service.accept('offer-1', 'admin-1', { notifyCustomer: false, notifyInvoices: true });

    expect(offersRepository.findByIdOrThrow).toHaveBeenCalledWith('offer-1');
    expect(offerResponseService.accept).toHaveBeenCalledWith(
      stored,
      { kind: 'admin', adminUserId: 'admin-1' },
      { notifyCustomer: false, notifyInvoices: true },
    );
    expect(accepted).toEqual(expect.objectContaining({ id: 'offer-1', canAccept: true, canDecline: true }));

    await service.decline('offer-1', 'admin-1');

    expect(offerResponseService.decline).toHaveBeenCalledWith(
      stored,
      { kind: 'admin', adminUserId: 'admin-1' },
      { notifyCustomer: undefined },
    );
  });

  it('flags accept / decline exactly where the customer could answer', async () => {
    const flags = async (patch: Record<string, unknown>) => {
      stored = offer(patch);
      const { canAccept, canDecline } = await service.get('offer-1');

      return { canAccept, canDecline };
    };

    expect(await flags({ expiresAt: null })).toEqual({ canAccept: true, canDecline: true });
    expect(await flags({ expiresAt: new Date('2000-01-01T00:00:00Z') })).toEqual({
      canAccept: false,
      canDecline: true,
    });

    for (const status of [OfferStatus.DRAFT, OfferStatus.ACCEPTED, OfferStatus.DECLINED, OfferStatus.REVOKED]) {
      expect(await flags({ status, expiresAt: null })).toEqual({ canAccept: false, canDecline: false });
    }
  });
});

describe('OffersAdminService order confirmation and held invoices', () => {
  let stored: Record<string, unknown>;
  const offersRepository = { findByIdOrThrow: jest.fn(async () => stored) };
  const offerConfirmationService = { getPdfBuffer: jest.fn() };
  const offerInvoiceReleaseService = { release: jest.fn(), reschedule: jest.fn(), listHeld: jest.fn() };
  const output = { sendDocument: jest.fn(async () => ({ id: 'job-2' })) };
  const service = new OffersAdminService(
    offersRepository as never,
    { findByOfferId: jest.fn().mockResolvedValue([]) } as never,
    { findByIdForTenant: jest.fn().mockResolvedValue({ id: 'user-1', email: 'user@example.com' }) } as never,
    {} as never,
    {} as never,
    { log: jest.fn() } as never,
    {} as never,
    {} as never,
    { publishOffer: jest.fn() } as never,
    { scheduleUpsert: jest.fn() } as never,
    new DocumentTermsStub(),
    { findByIds: jest.fn().mockResolvedValue([]) } as never,
    new OfferInvoicingConfigService(),
    undefined,
    undefined,
    undefined,
    output as never,
    undefined,
    undefined,
    offerConfirmationService as never,
    offerInvoiceReleaseService as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    stored = {
      id: 'offer-1',
      userId: 'user-1',
      offerNumber: 'OFF-1',
      status: OfferStatus.ACCEPTED,
      currency: 'EUR',
      totalGross: 119,
      subtotalNet: 100,
      taxTotal: 19,
      billToOpenPositions: false,
      invoicingMode: 'manual',
      invoiceDelayDays: 14,
      confirmationNumber: 'OFF-1-OC',
      confirmationSentAt: null,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      lineItems: [],
    };
    offerInvoiceReleaseService.listHeld.mockResolvedValue([
      {
        id: 'inv-1',
        currency: 'EUR',
        totalGross: 119,
        scheduledIssueAt: null,
        createdAt: new Date('2026-01-02T00:00:00Z'),
      },
    ]);
  });

  it('lists held invoices and the confirmation state on the detail', async () => {
    const detail = await service.get('offer-1');

    expect(detail).toEqual(
      expect.objectContaining({
        invoicingMode: 'manual',
        invoiceDelayDays: 14,
        effectiveInvoicing: { mode: 'manual', delayDays: 14 },
        confirmationNumber: 'OFF-1-OC',
        canDownloadConfirmation: true,
        canSendConfirmation: true,
        heldInvoices: [
          {
            invoiceId: 'inv-1',
            currency: 'EUR',
            totalGross: 119,
            scheduledIssueAt: null,
            createdAt: '2026-01-02T00:00:00.000Z',
          },
        ],
      }),
    );
  });

  it('does not look for held invoices before acceptance', async () => {
    stored = { ...stored, status: OfferStatus.ARCHIVED };

    await expect(service.get('offer-1')).resolves.toEqual(expect.objectContaining({ heldInvoices: [] }));
    expect(offerInvoiceReleaseService.listHeld).not.toHaveBeenCalled();
  });

  it('issues a held invoice of this offer (email unless suppressed)', async () => {
    await service.issueHeldInvoice('offer-1', 'inv-1', 'admin-1', { notifyCustomer: false });

    expect(offerInvoiceReleaseService.release).toHaveBeenCalledWith('inv-1', {
      releasedBy: 'admin',
      adminUserId: 'admin-1',
      notifyCustomer: false,
      offerId: 'offer-1',
    });
  });

  it('moves or clears the release date', async () => {
    await service.rescheduleHeldInvoice('offer-1', 'inv-1', 'admin-1', { scheduledIssueAt: '2027-01-10T00:00:00Z' });
    expect(offerInvoiceReleaseService.reschedule).toHaveBeenLastCalledWith(
      'offer-1',
      'inv-1',
      new Date('2027-01-10T00:00:00Z'),
      'admin-1',
    );

    await service.rescheduleHeldInvoice('offer-1', 'inv-1', 'admin-1', { scheduledIssueAt: null });
    expect(offerInvoiceReleaseService.reschedule).toHaveBeenLastCalledWith('offer-1', 'inv-1', null, 'admin-1');
  });

  it('spools the confirmation on email or letter and serves its PDF', async () => {
    await expect(service.sendConfirmation('offer-1', 'admin-1')).resolves.toEqual(
      expect.objectContaining({ spoolJobId: 'job-2' }),
    );
    expect(output.sendDocument).toHaveBeenCalledWith({
      documentType: 'order_confirmation',
      documentId: 'offer-1',
      channel: 'email',
      adminUserId: 'admin-1',
    });

    await service.sendConfirmationLetter('offer-1', 'admin-1');
    expect(output.sendDocument).toHaveBeenLastCalledWith({
      documentType: 'order_confirmation',
      documentId: 'offer-1',
      channel: 'letter',
      adminUserId: 'admin-1',
    });

    offerConfirmationService.getPdfBuffer.mockResolvedValue({ buffer: Buffer.from('%PDF'), filename: 'OFF-1-OC.pdf' });
    await expect(service.readConfirmationPdf('offer-1')).resolves.toEqual(
      expect.objectContaining({ filename: 'OFF-1-OC.pdf' }),
    );
  });
});
