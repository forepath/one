import { ProjectPricingModel } from '../../projects/entities/project.enums';
import { EMPTY_CUSTOMER_REFERENCES } from '../../utils/customer-reference.utils';
import { OfferFulfillmentStatus } from '../constants/offer-fulfillment-status.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';

import { OfferFulfillmentService } from './offer-fulfillment.service';

/** The offer line carries neither a setup fee nor a first price. */
const NO_FIXED_START_RATES = { plan: { setupNet: null, firstPeriodNet: null }, addons: {} };

describe('OfferFulfillmentService project lines', () => {
  const offersRepository = { findByIdOrThrow: jest.fn(), update: jest.fn() };
  const offerLineItemsRepository = { findByOfferId: jest.fn(), findByIdOrThrow: jest.fn(), update: jest.fn() };
  const projectsAdminService = { create: jest.fn() };
  const billingNotificationPublisher = {
    publishOfferLineFulfilled: jest.fn(),
    publishOfferLineFulfillmentFailed: jest.fn(),
  };
  const auditLog = { log: jest.fn() };
  let service: OfferFulfillmentService;
  const offer = { id: 'o1', userId: 'u1', currency: 'EUR', status: OfferStatus.ACCEPTED };
  const projectLine = (payload: Record<string, unknown>) => ({
    id: 'l1',
    offerId: 'o1',
    lineType: OfferLineType.PROJECT_TEMPLATE,
    description: 'Website',
    unitPriceNet: 100,
    fulfillmentStatus: OfferFulfillmentStatus.PENDING,
    projectTemplatePayload: payload,
  });
  const inventoryWithdrawalRequests = { raiseForOfferLines: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    offersRepository.findByIdOrThrow.mockResolvedValue(offer);
    projectsAdminService.create.mockResolvedValue({ id: 'p1' });
    service = new OfferFulfillmentService(
      offersRepository as never,
      offerLineItemsRepository as never,
      {} as never,
      {} as never,
      projectsAdminService as never,
      {} as never,
      {} as never,
      {} as never,
      billingNotificationPublisher as never,
      auditLog as never,
      inventoryWithdrawalRequests as never,
      {} as never,
    );
  });

  it('creates the project with the offered maximum / fixed price', async () => {
    offerLineItemsRepository.findByIdOrThrow.mockResolvedValue(
      projectLine({ name: 'Site', hourlyRateNet: 120, pricingModel: 'fixed', priceLimitNet: 9000, targetHours: 80 }),
    );

    await service.fulfillLine('o1', 'l1');

    expect(projectsAdminService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        name: 'Site',
        hourlyRateNet: 120,
        targetHours: 80,
        pricingModel: ProjectPricingModel.FIXED,
        priceLimitNet: 9000,
      }),
    );
    expect(offerLineItemsRepository.update).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ fulfillmentStatus: OfferFulfillmentStatus.COMPLETED, resultProjectId: 'p1' }),
    );
  });

  it('keeps legacy and unknown payloads hourly', async () => {
    offerLineItemsRepository.findByIdOrThrow.mockResolvedValue(
      projectLine({ name: 'Site', hourlyRateNet: 120, pricingModel: 'weekly' }),
    );

    await service.fulfillLine('o1', 'l1');

    expect(projectsAdminService.create).toHaveBeenCalledWith(
      expect.objectContaining({ pricingModel: ProjectPricingModel.HOURLY, priceLimitNet: null }),
    );
  });
});

describe('OfferFulfillmentService standard lines invoice notification', () => {
  const offer = { id: 'o1', userId: 'u1', currency: 'EUR', status: OfferStatus.ACCEPTED, billToOpenPositions: false };
  const line = {
    id: 'l1',
    offerId: 'o1',
    lineType: OfferLineType.STANDARD,
    description: 'Setup',
    quantity: 1,
    unitPriceNet: 100,
    lineNet: 100,
    fulfillmentStatus: OfferFulfillmentStatus.PENDING,
    scheduledAt: null,
  };
  const invoiceService = { createDraft: jest.fn() };
  const invoiceIssuanceService = { issueDraft: jest.fn() };
  let service: OfferFulfillmentService;

  beforeEach(() => {
    jest.resetAllMocks();
    invoiceService.createDraft.mockResolvedValue({ id: 'd1' });
    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'i1', invoiceNumber: 'INV-1' });
    service = new OfferFulfillmentService(
      { findByIdOrThrow: jest.fn().mockResolvedValue({ ...offer, lineItems: [line] }), update: jest.fn() } as never,
      { update: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      invoiceService as never,
      invoiceIssuanceService as never,
      {} as never,
      { publishOfferLineFulfilled: jest.fn() } as never,
      { log: jest.fn() } as never,
      { raiseForOfferLines: jest.fn() } as never,
      {} as never,
    );
  });

  it('emails the issued invoice by default and holds it back when asked', async () => {
    await service.fulfillAcceptedOffer('o1');
    expect(invoiceIssuanceService.issueDraft).toHaveBeenLastCalledWith(
      'd1',
      expect.objectContaining({ skipNotification: undefined }),
    );

    await service.fulfillAcceptedOffer('o1', { skipInvoiceNotification: true });
    expect(invoiceIssuanceService.issueDraft).toHaveBeenLastCalledWith(
      'd1',
      expect.objectContaining({ skipNotification: true }),
    );
  });
});

describe('OfferFulfillmentService held invoices (delayed / manual invoicing)', () => {
  const offer = {
    id: 'o1',
    userId: 'u1',
    offerNumber: 'OFF-1',
    currency: 'EUR',
    status: OfferStatus.ACCEPTED,
    billToOpenPositions: false,
    paymentDueDays: 30,
    deliveryTermsCode: 'EXW',
    deliveryTermsPlace: 'Berlin',
    deliveryTermsText: null,
  };
  const line = {
    id: 'l1',
    offerId: 'o1',
    lineType: OfferLineType.ARTICLE,
    description: 'Router',
    quantity: 2,
    unitPriceNet: 50,
    lineNet: 100,
    fulfillmentStatus: OfferFulfillmentStatus.PENDING,
    scheduledAt: null,
  };
  const invoiceService = { createDraft: jest.fn() };
  const invoiceIssuanceService = { issueDraft: jest.fn() };
  const invoicesRepository = { update: jest.fn() };
  const lineItemsRepository = { update: jest.fn() };
  const notifications = { publishOfferLineFulfilled: jest.fn(), publishOfferInvoiceHeld: jest.fn() };
  const auditLog = { log: jest.fn() };
  const withdrawals = { raiseForOfferLines: jest.fn() };
  const invoicingConfig = { resolve: jest.fn() };

  function build(): OfferFulfillmentService {
    return new OfferFulfillmentService(
      { findByIdOrThrow: jest.fn().mockResolvedValue({ ...offer, lineItems: [line] }), update: jest.fn() } as never,
      lineItemsRepository as never,
      {} as never,
      {} as never,
      {} as never,
      invoiceService as never,
      invoiceIssuanceService as never,
      {} as never,
      notifications as never,
      auditLog as never,
      withdrawals as never,
      invoicesRepository as never,
      undefined as never,
      invoicingConfig as never,
    );
  }

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers({ now: new Date('2026-12-16T10:00:00.000Z') });
    invoiceService.createDraft.mockResolvedValue({ id: 'd1' });
    invoicesRepository.update.mockImplementation(async (id: string, data: Record<string, unknown>) => ({
      id,
      currency: 'EUR',
      totalGross: 119,
      ...data,
    }));
  });

  afterEach(() => jest.useRealTimers());

  it('holds the draft until the release date (delayed) with the offer terms, without issuing it', async () => {
    invoicingConfig.resolve.mockReturnValue({ mode: 'delayed', delayDays: 14 });

    await build().fulfillAcceptedOffer('o1');

    expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
    expect(invoicesRepository.update).toHaveBeenCalledWith('d1', {
      scheduledIssueAt: new Date('2026-12-30T10:00:00.000Z'),
      paymentDueDays: 30,
      deliveryTermsCode: 'EXW',
      deliveryTermsPlace: 'Berlin',
      deliveryTermsText: null,
    });
    expect(lineItemsRepository.update).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ fulfillmentStatus: OfferFulfillmentStatus.COMPLETED, resultInvoiceId: 'd1' }),
    );
    expect(notifications.publishOfferInvoiceHeld).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'o1' }),
      expect.objectContaining({ id: 'd1', scheduledIssueAt: new Date('2026-12-30T10:00:00.000Z') }),
    );
    expect(auditLog.log).toHaveBeenCalledWith(
      expect.objectContaining({ process: 'offer.invoice.held', invoiceId: 'd1', offerId: 'o1' }),
    );
    // Article withdrawals are requested right away: the goods leave with the acceptance, not with the invoice.
    expect(withdrawals.raiseForOfferLines).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1' }), [
      expect.objectContaining({ id: 'l1' }),
    ]);
  });

  it('holds the draft without a release date for manual invoicing', async () => {
    invoicingConfig.resolve.mockReturnValue({ mode: 'manual', delayDays: 14 });

    await build().fulfillAcceptedOffer('o1');

    expect(invoiceIssuanceService.issueDraft).not.toHaveBeenCalled();
    expect(invoicesRepository.update).toHaveBeenCalledWith('d1', expect.objectContaining({ scheduledIssueAt: null }));
  });

  it('issues right away for immediate invoicing (unchanged)', async () => {
    invoicingConfig.resolve.mockReturnValue({ mode: 'immediate', delayDays: 14 });
    invoiceIssuanceService.issueDraft.mockResolvedValue({ id: 'd1', invoiceNumber: 'INV-1' });

    await build().fulfillAcceptedOffer('o1');

    expect(invoiceIssuanceService.issueDraft).toHaveBeenCalledWith('d1', expect.anything());
    expect(invoicesRepository.update).not.toHaveBeenCalled();
    expect(notifications.publishOfferInvoiceHeld).not.toHaveBeenCalled();
  });
});

describe('OfferFulfillmentService currency guard', () => {
  const planLine = {
    id: 'pl1',
    offerId: 'o1',
    lineType: OfferLineType.PLAN_TEMPLATE,
    planId: 'plan-1',
    description: 'Cloud',
    fulfillmentStatus: OfferFulfillmentStatus.PENDING,
    scheduledAt: null,
  };
  const standardLine = {
    id: 'sl1',
    offerId: 'o1',
    lineType: OfferLineType.STANDARD,
    description: 'Setup',
    quantity: 1,
    unitPriceNet: 100,
    lineNet: 100,
    fulfillmentStatus: OfferFulfillmentStatus.PENDING,
    scheduledAt: null,
  };
  const lineItemsRepository = { update: jest.fn(), findByOfferId: jest.fn() };
  const preparation = { prepareForUser: jest.fn() };
  const subscriptionService = { createSubscriptionFromPrepared: jest.fn() };
  const openPositionsRepository = { createUniqueBySourceRef: jest.fn() };
  const invoiceService = { createDraft: jest.fn() };
  const notifications = { publishOfferLineFulfilled: jest.fn(), publishOfferLineFulfillmentFailed: jest.fn() };

  function build(offer: Record<string, unknown>, customerCurrency?: string) {
    return new OfferFulfillmentService(
      { findByIdOrThrow: jest.fn().mockResolvedValue(offer), update: jest.fn() } as never,
      lineItemsRepository as never,
      subscriptionService as never,
      preparation as never,
      {} as never,
      invoiceService as never,
      { issueDraft: jest.fn().mockResolvedValue({ id: 'i1' }) } as never,
      openPositionsRepository as never,
      notifications as never,
      { log: jest.fn() } as never,
      { raiseForOfferLines: jest.fn() } as never,
      {} as never,
      (customerCurrency ? { resolve: jest.fn().mockResolvedValue(customerCurrency) } : undefined) as never,
    );
  }

  beforeEach(() => {
    jest.resetAllMocks();
    preparation.prepareForUser.mockResolvedValue({});
    subscriptionService.createSubscriptionFromPrepared.mockResolvedValue({ id: 'sub-1' });
  });

  it('fails a plan template line of a non-EUR offer without creating a subscription', async () => {
    const service = build({
      id: 'o1',
      userId: 'u1',
      currency: 'USD',
      status: OfferStatus.ACCEPTED,
      billToOpenPositions: false,
      lineItems: [planLine],
    });

    await expect(service.fulfillAcceptedOffer('o1')).rejects.toThrow(/customer's billing currency \(EUR\)/);
    expect(preparation.prepareForUser).not.toHaveBeenCalled();
    expect(subscriptionService.createSubscriptionFromPrepared).not.toHaveBeenCalled();
    expect(lineItemsRepository.update).toHaveBeenCalledWith(
      'pl1',
      expect.objectContaining({ fulfillmentStatus: OfferFulfillmentStatus.FAILED }),
    );
  });

  it('never books non-EUR standard lines into (EUR) open positions', async () => {
    const service = build({
      id: 'o1',
      userId: 'u1',
      currency: 'CHF',
      status: OfferStatus.ACCEPTED,
      billToOpenPositions: true,
      // The plan line was fulfilled before (e.g. created while the check did not exist).
      lineItems: [
        { ...planLine, fulfillmentStatus: OfferFulfillmentStatus.COMPLETED, resultSubscriptionId: 'sub-1' },
        standardLine,
      ],
    });

    await expect(service.fulfillAcceptedOffer('o1')).rejects.toThrow(/open positions/);
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(invoiceService.createDraft).not.toHaveBeenCalled();
    expect(lineItemsRepository.update).toHaveBeenCalledWith(
      'sl1',
      expect.objectContaining({ fulfillmentStatus: OfferFulfillmentStatus.FAILED }),
    );
  });

  it('keeps EUR offers billing to open positions', async () => {
    const service = build({
      id: 'o1',
      userId: 'u1',
      currency: 'EUR',
      status: OfferStatus.ACCEPTED,
      billToOpenPositions: true,
      lineItems: [planLine, standardLine],
    });

    await service.fulfillAcceptedOffer('o1');
    expect(subscriptionService.createSubscriptionFromPrepared).toHaveBeenCalled();
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'sub-1', adjustmentNet: '100.0000' }),
    );
  });

  it("carries the accepted offer's references to its subscription and open positions", async () => {
    const references = {
      customerOrderReference: 'PO-4711',
      customerOrderDate: '2026-12-10',
      customerContractReference: 'FRAME',
      customerProjectReference: null,
      buyerReference: null,
    };
    const service = build({
      id: 'o1',
      userId: 'u1',
      currency: 'EUR',
      status: OfferStatus.ACCEPTED,
      billToOpenPositions: true,
      lineItems: [planLine, standardLine],
      ...references,
    });

    await service.fulfillAcceptedOffer('o1');
    expect(subscriptionService.createSubscriptionFromPrepared).toHaveBeenCalledWith(
      'u1',
      {},
      expect.objectContaining({ customerReferences: references }),
    );
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'sub-1', ...references }),
    );
  });

  it('EUR offers create subscriptions without currency options (unchanged)', async () => {
    const service = build(
      { id: 'o1', userId: 'u1', currency: 'EUR', status: OfferStatus.ACCEPTED, lineItems: [planLine] },
      'EUR',
    );

    await service.fulfillAcceptedOffer('o1');
    expect(subscriptionService.createSubscriptionFromPrepared).toHaveBeenCalledWith(
      'u1',
      {},
      {
        promotionCode: undefined,
        autoBackorder: undefined,
        fixedStartRates: NO_FIXED_START_RATES,
        customerReferences: EMPTY_CUSTOMER_REFERENCES,
      },
    );
  });

  it('offers in the customer billing currency create the subscription in it at the offer line price', async () => {
    const service = build(
      {
        id: 'o1',
        userId: 'u1',
        currency: 'USD',
        status: OfferStatus.ACCEPTED,
        billToOpenPositions: true,
        lineItems: [{ ...planLine, unitPriceNet: '24.5000' }, standardLine],
      },
      'USD',
    );

    await service.fulfillAcceptedOffer('o1');
    expect(subscriptionService.createSubscriptionFromPrepared).toHaveBeenCalledWith(
      'u1',
      {},
      {
        promotionCode: undefined,
        autoBackorder: undefined,
        currency: 'USD',
        fixedPeriodNet: 24.5,
        fixedStartRates: NO_FIXED_START_RATES,
        customerReferences: EMPTY_CUSTOMER_REFERENCES,
      },
    );
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({ subscriptionId: 'sub-1', adjustmentNet: '100.0000', currency: 'USD' }),
    );
  });

  it('rejects an EUR plan line for a customer billing in another currency', async () => {
    const service = build(
      { id: 'o1', userId: 'u1', currency: 'EUR', status: OfferStatus.ACCEPTED, lineItems: [planLine] },
      'CHF',
    );

    await expect(service.fulfillAcceptedOffer('o1')).rejects.toThrow(/billing currency \(CHF\); this offer is in EUR/);
    expect(subscriptionService.createSubscriptionFromPrepared).not.toHaveBeenCalled();
  });
});
