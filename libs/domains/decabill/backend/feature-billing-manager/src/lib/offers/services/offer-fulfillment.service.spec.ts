import { ProjectPricingModel } from '../../projects/entities/project.enums';
import { OfferFulfillmentStatus } from '../constants/offer-fulfillment-status.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';

import { OfferFulfillmentService } from './offer-fulfillment.service';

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

  it('EUR offers create subscriptions without currency options (unchanged)', async () => {
    const service = build(
      { id: 'o1', userId: 'u1', currency: 'EUR', status: OfferStatus.ACCEPTED, lineItems: [planLine] },
      'EUR',
    );

    await service.fulfillAcceptedOffer('o1');
    expect(subscriptionService.createSubscriptionFromPrepared).toHaveBeenCalledWith(
      'u1',
      {},
      { promotionCode: undefined, autoBackorder: undefined },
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
