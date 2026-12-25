import { InvoiceStatus } from '../constants/invoice-status.constants';
import { BillingIntervalType } from '../entities/service-plan.entity';

import {
  CONFIG_CHANGE_ADJUSTMENT_KINDS,
  CONFIG_CHANGE_CREDIT_REASON,
  SubscriptionConfigChangeBillingService,
} from './subscription-config-change-billing.service';

const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGED_AT = new Date('2026-03-15T12:00:00.000Z');
const PERIOD_START = new Date(CHANGED_AT.getTime() - 5 * DAY_MS);
const PERIOD_END = new Date(CHANGED_AT.getTime() + 5 * DAY_MS);

/** Ten-day cycles keep proration exact: five elapsed days are always half a period. */
function buildPlan(billInAdvance: boolean) {
  return {
    id: 'plan-1',
    name: 'Pro',
    billInAdvance,
    billingIntervalType: BillingIntervalType.DAY,
    billingIntervalValue: 10,
    billingDayOfMonth: undefined,
  };
}

function buildChange(
  overrides: { currentPeriodNet?: number; periodDeltaNet?: number; immediateAdjustmentNet?: number } = {},
) {
  const currentPeriodNet = overrides.currentPeriodNet ?? 100;
  const periodDeltaNet = overrides.periodDeltaNet ?? 0;

  return {
    id: 'change-1',
    subscriptionId: 'sub-1',
    billingDisclaimerSnapshot: {
      currentPeriodNet,
      newPeriodNet: currentPeriodNet + periodDeltaNet,
      periodDeltaNet,
      immediateAdjustmentNet: overrides.immediateAdjustmentNet ?? 0,
      currency: 'EUR',
      effectiveAt: CHANGED_AT.toISOString(),
      notes: [],
    },
  };
}

describe('SubscriptionConfigChangeBillingService', () => {
  const openPositionsRepository = {
    create: jest.fn(),
    createUniqueBySourceRef: jest.fn(),
    findBySourceRef: jest.fn(),
    findConfigChangeAdjustment: jest.fn(),
  };
  const subscriptionsRepository = { update: jest.fn() };
  const invoicesRepository = {
    findLatestBySubscription: jest.fn(),
    findLatestBillableBySubscription: jest.fn(),
    findVoidedPeriodInvoice: jest.fn(),
    findBillableWithCorrections: jest.fn(),
    update: jest.fn(),
    findByIdForUpdate: jest.fn(),
  };
  const invoiceCreditDocumentsRepository = {
    create: jest.fn(),
    createUniqueBySourceRef: jest.fn(),
    findBySourceRef: jest.fn(),
    findConfigChangeCredit: jest.fn(),
    findByInvoiceId: jest.fn(),
    findByIdForUpdate: jest.fn(),
    markSettlementComplete: jest.fn(),
  };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const taxCalculationService = {
    computeLines: jest.fn((lines: { quantity: number; unitPriceNet: number }[]) => ({
      totalGross: Math.round(lines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0) * 100) / 100,
    })),
  };
  const invoiceTaxContextService = { resolveForUser: jest.fn() };
  const promotionApplicationService = { priceDifferenceDiscountShare: jest.fn() };
  const billingIssuerConfig = { getConfig: jest.fn() };
  const invoicePdfService = { generatePartialCreditDocumentAndStore: jest.fn() };
  const billingEmailPublisher = { publishPartialCreditDocument: jest.fn() };
  const auditLog = { log: jest.fn() };
  const billingNotificationPublisher = { publishInvoice: jest.fn(), publish: jest.fn() };
  const managerInvoiceSave = jest.fn(async (entity: unknown) => entity);
  const managerMock = {
    getRepository: jest.fn(() => ({
      save: managerInvoiceSave,
    })),
  };
  const dataSource = {
    transaction: jest.fn(async (callback: (manager: typeof managerMock) => Promise<unknown>) => callback(managerMock)),
    getRepository: jest.fn(() => ({ find: jest.fn().mockResolvedValue([{ lineNet: 100, taxRate: 0 }]) })),
  };
  /** Half of the running period is over at the change. */
  let periodInvoiced = true;
  const chargePeriods = {
    priceChange: jest.fn(async (_subscription: unknown, plan: { billInAdvance: boolean }, delta: number) => {
      const invoiced = plan.billInAdvance && periodInvoiced;

      return {
        periodInvoiced: invoiced,
        adjustmentNet: invoiced ? delta / 2 : -delta / 2,
        from: PERIOD_START,
        until: CHANGED_AT,
      };
    }),
  };
  const documentSettlementService = { apply: jest.fn() };
  const service = new SubscriptionConfigChangeBillingService(
    openPositionsRepository as never,
    subscriptionsRepository as never,
    invoicesRepository as never,
    invoiceCreditDocumentsRepository as never,
    customerProfilesRepository as never,
    taxCalculationService as never,
    invoiceTaxContextService as never,
    promotionApplicationService as never,
    billingIssuerConfig as never,
    invoicePdfService as never,
    billingEmailPublisher as never,
    auditLog as never,
    dataSource as never,
    documentSettlementService as never,
    chargePeriods as never,
    billingNotificationPublisher as never,
  );
  const subscription = {
    id: 'sub-1',
    number: 'SUB-1',
    userId: 'user-1',
    planId: 'plan-1',
    currentPeriodStart: PERIOD_START,
    currentPeriodEnd: PERIOD_END,
    createdAt: PERIOD_START,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    openPositionsRepository.findConfigChangeAdjustment.mockResolvedValue(null);
    openPositionsRepository.findBySourceRef.mockResolvedValue(null);
    periodInvoiced = true;
    openPositionsRepository.createUniqueBySourceRef.mockImplementation(async (dto) => ({
      entity: { id: 'pos-new', ...dto },
      created: true,
    }));
    invoiceCreditDocumentsRepository.findConfigChangeCredit.mockResolvedValue(null);
    invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValue(null);
    invoiceCreditDocumentsRepository.createUniqueBySourceRef.mockImplementation(async (dto) => ({
      entity: { id: 'credit-new', ...dto },
      created: true,
    }));
    invoicesRepository.findLatestBySubscription.mockResolvedValue(null);
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue(null);
    invoicesRepository.findBillableWithCorrections.mockResolvedValue([]);
    invoiceCreditDocumentsRepository.findByInvoiceId.mockResolvedValue([]);
    invoiceTaxContextService.resolveForUser.mockResolvedValue({
      treatment: undefined,
      forceChargeNonEuIssuerEuB2b: false,
    });
    promotionApplicationService.priceDifferenceDiscountShare.mockResolvedValue(0);
    customerProfilesRepository.findByUserId.mockResolvedValue({ firstName: 'Ada', email: 'ada@example.com' });
    billingIssuerConfig.getConfig.mockReturnValue({ name: 'Issuer' });
    invoicePdfService.generatePartialCreditDocumentAndStore.mockResolvedValue({
      storageKey: 'credits/doc.pdf',
      documentNumber: 'INV-1-C1',
    });
    invoiceCreditDocumentsRepository.findByIdForUpdate.mockImplementation(async (_id, _manager) => ({
      id: 'credit-new',
      invoiceId: 'inv-1',
      creditNet: 10,
      creditGross: 10,
      settlementComplete: false,
    }));
    invoicesRepository.findByIdForUpdate.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '30.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });
    dataSource.getRepository.mockImplementation(() => ({
      find: jest.fn().mockResolvedValue([{ lineNet: 100, taxRate: 0 }]),
    }));
    documentSettlementService.apply.mockResolvedValue({
      created: true,
      becameSettled: false,
      settlement: { id: 'set-1' },
      document: { id: 'inv-1', status: InvoiceStatus.PARTIALLY_PAID, balanceDue: 20 },
    });
  });

  it('corrects the used time of a period billed afterwards and leaves its schedule alone', async () => {
    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(false) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -100 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('charged');
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriptionId: 'sub-1',
        userId: 'user-1',
        adjustmentNet: '50.0000',
        adjustmentKind: CONFIG_CHANGE_ADJUSTMENT_KINDS.CHARGE,
        billUntil: CHANGED_AT,
        sourceRef: 'config_change:change-1',
      }),
    );
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('books adjustments of a non-EUR subscription in its currency (EUR rows without currency field)', async () => {
    await service.apply({
      subscription: { ...subscription, currency: 'JPY' } as never,
      plan: buildPlan(false) as never,
      change: buildChange({ currentPeriodNet: 1000, periodDeltaNet: -1000.8 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({ adjustmentNet: '500.0000', currency: 'JPY' }),
    );

    openPositionsRepository.createUniqueBySourceRef.mockClear();

    await service.apply({
      subscription: subscription as never,
      plan: buildPlan(false) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -100 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(openPositionsRepository.createUniqueBySourceRef.mock.calls[0][0]).not.toHaveProperty('currency');
  });

  it('credits the elapsed share of the delta when the advance period is not invoiced yet', async () => {
    periodInvoiced = false;

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({
        currentPeriodNet: 100,
        periodDeltaNet: 20,
      }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        adjustmentNet: '-10.0000',
        adjustmentKind: CONFIG_CHANGE_ADJUSTMENT_KINDS.CREDIT,
        sourceRef: 'config_change:change-1',
      }),
    );
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('reports no billing outcome when the adjustment rounds away', async () => {
    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(false) as never,
      change: buildChange({ currentPeriodNet: 0 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('none');
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('issues a partial credit document when the advance period was already invoiced', async () => {
    periodInvoiced = true;
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '30.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({
        currentPeriodNet: 100,
        periodDeltaNet: -20,
      }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: 'inv-1',
        creditNet: 10,
        creditGross: 10,
        reason: CONFIG_CHANGE_CREDIT_REASON,
        description: expect.stringContaining('change-1'),
        sourceRef: 'config_change:change-1',
      }),
    );
    expect(dataSource.transaction).toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.markSettlementComplete).toHaveBeenCalledWith('credit-new', managerMock);
    expect(documentSettlementService.apply).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'credit',
        amount: 10,
        creditDocumentId: 'credit-new',
        sourceRef: 'credit:credit-new',
      }),
      managerMock,
    );
    expect(billingEmailPublisher.publishPartialCreditDocument).toHaveBeenCalled();
    // No negative carry-forward position: excess credit stays as customer credit on the invoice.
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    // Balance remains open: no settlement webhook.
    expect(billingNotificationPublisher.publishInvoice).not.toHaveBeenCalled();
  });

  describe('a decrease after an increase that was charged separately', () => {
    const invoiceOf = (id: string, subtotalNet: number) => ({
      id,
      invoiceNumber: id,
      subtotalNet,
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });
    const decrease = async () =>
      await service.apply({
        subscription: subscription as never,
        plan: buildPlan(true) as never,
        // Half of the period is left: 50 to give back, the invoice of the period charged 30.
        change: buildChange({ currentPeriodNet: 110, periodDeltaNet: -100 }) as never,
        changedAt: CHANGED_AT,
      });
    const credits = () =>
      invoiceCreditDocumentsRepository.createUniqueBySourceRef.mock.calls.map(([credit]) => [
        credit.invoiceId,
        credit.creditNet,
        credit.sourceRef,
      ]);

    beforeEach(() => {
      periodInvoiced = true;
      invoicesRepository.findLatestBillableBySubscription.mockResolvedValue(invoiceOf('period', 30));
    });

    it('credits the invoice of the increase first and the invoice of the period last', async () => {
      invoicesRepository.findBillableWithCorrections.mockResolvedValue([invoiceOf('increase', 40)]);

      expect(await decrease()).toBe('credited');
      expect(credits()).toEqual([
        ['increase', 20, 'config_change:change-1:1'],
        ['period', 30, 'config_change:change-1'],
      ]);
      expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    });

    it('takes what no invoice can carry off the next invoice', async () => {
      expect(await decrease()).toBe('credited');
      expect(credits()).toEqual([['period', 30, 'config_change:change-1']]);
      expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
        expect.objectContaining({
          adjustmentNet: '-20.0000',
          adjustmentKind: CONFIG_CHANGE_ADJUSTMENT_KINDS.CREDIT,
          sourceRef: 'config_change:change-1:rest',
        }),
      );
    });

    it('still issues the credit note when a failed run only booked the rest', async () => {
      openPositionsRepository.findConfigChangeAdjustment.mockResolvedValue({
        subscriptionId: 'sub-1',
        adjustmentNet: '-20.0000',
        sourceRef: 'config_change:change-1:rest',
      });

      expect(await decrease()).toBe('credited');
      expect(credits()).toEqual([['period', 30, 'config_change:change-1']]);
    });

    it('counts a credit note of a failed run once', async () => {
      invoicesRepository.findBillableWithCorrections.mockResolvedValue([invoiceOf('increase', 40)]);
      invoiceCreditDocumentsRepository.findBySourceRef.mockImplementation(async (ref: string) =>
        ref === 'config_change:change-1:1' ? { id: 'credit-x', creditNet: '20.00', settlementComplete: true } : null,
      );

      expect(await decrease()).toBe('credited');
      expect(credits()).toEqual([['period', 30, 'config_change:change-1']]);
      expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    });

    it('credits nothing on an invoice that was credited completely', async () => {
      invoiceCreditDocumentsRepository.findByInvoiceId.mockResolvedValue([{ creditNet: '30.00' }]);

      expect(await decrease()).toBe('credited');
      expect(credits()).toEqual([]);
      expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
        expect.objectContaining({ adjustmentNet: '-50.0000' }),
      );
    });
  });

  it('publishes invoice.paid after commit when the partial credit settles the remaining balance', async () => {
    periodInvoiced = true;
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '10.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });
    invoicesRepository.findByIdForUpdate.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      status: InvoiceStatus.ISSUED,
      balanceDue: '10.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });

    documentSettlementService.apply.mockResolvedValue({
      created: true,
      becameSettled: true,
      settlement: { id: 'set-1' },
      document: { id: 'inv-1', status: InvoiceStatus.CREDITED, balanceDue: 0 },
    });

    let committed = false;

    dataSource.transaction.mockImplementationOnce(async (callback) => {
      const result = await callback(managerMock);

      expect(billingNotificationPublisher.publishInvoice).not.toHaveBeenCalled();
      committed = true;

      return result;
    });

    await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({
        currentPeriodNet: 100,
        periodDeltaNet: -20,
      }) as never,
      changedAt: CHANGED_AT,
    });

    expect(committed).toBe(true);
    // Settled by the credit note alone: credited, not paid.
    expect(billingNotificationPublisher.publishInvoice).toHaveBeenCalledWith(
      'invoice.credited',
      expect.objectContaining({ id: 'inv-1', status: InvoiceStatus.CREDITED, balanceDue: 0 }),
    );
  });

  it('skips re-settlement when a billed open position already marks the change', async () => {
    openPositionsRepository.findBySourceRef.mockImplementation(async (sourceRef: string) => {
      if (sourceRef === 'config_change:change-1') {
        return {
          id: 'pos-1',
          subscriptionId: 'sub-1',
          adjustmentNet: '50.0000',
          adjustmentKind: 'config_change_arrear',
          invoiceRefId: 'inv-old',
          description: 'Configuration change change-1 (SUB-1)',
        };
      }

      return null;
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(false) as never,
      change: buildChange({ currentPeriodNet: 100 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('charged');
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  it('skips re-settlement when a config-change credit document is already fully settled', async () => {
    invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValue({
      id: 'credit-1',
      reason: CONFIG_CHANGE_CREDIT_REASON,
      description: 'Configuration change change-1 credit (SUB-1)',
      settlementComplete: true,
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -20 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.markSettlementComplete).not.toHaveBeenCalled();
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
  });

  it('finishes settlement when an existing credit document is not yet settled', async () => {
    invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValue({
      id: 'credit-1',
      invoiceId: 'inv-1',
      creditNet: 10,
      creditGross: 10,
      reason: CONFIG_CHANGE_CREDIT_REASON,
      description: 'Configuration change change-1 credit (SUB-1)',
      settlementComplete: false,
    });
    invoiceCreditDocumentsRepository.findByIdForUpdate.mockResolvedValue({
      id: 'credit-1',
      invoiceId: 'inv-1',
      creditNet: 10,
      creditGross: 10,
      settlementComplete: false,
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -20 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.markSettlementComplete).toHaveBeenCalledWith('credit-1', managerMock);
    expect(documentSettlementService.apply).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'credit', amount: 10 }),
      managerMock,
    );
    expect(billingEmailPublisher.publishPartialCreditDocument).not.toHaveBeenCalled();
  });

  it('finalizes settlement when createUniqueBySourceRef reports an existing credit document', async () => {
    periodInvoiced = true;
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '30.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });
    invoiceCreditDocumentsRepository.createUniqueBySourceRef.mockResolvedValue({
      entity: {
        id: 'credit-existing',
        invoiceId: 'inv-1',
        creditNet: 10,
        creditGross: 10,
        settlementComplete: false,
      },
      created: false,
    });
    invoiceCreditDocumentsRepository.findByIdForUpdate.mockResolvedValue({
      id: 'credit-existing',
      invoiceId: 'inv-1',
      creditNet: 10,
      creditGross: 10,
      settlementComplete: false,
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -20 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(billingEmailPublisher.publishPartialCreditDocument).not.toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.markSettlementComplete).toHaveBeenCalledWith(
      'credit-existing',
      managerMock,
    );
    expect(documentSettlementService.apply).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'credit', sourceRef: 'credit:credit-existing' }),
      managerMock,
    );
  });

  it('credits only what the customer paid after promotions', async () => {
    periodInvoiced = true;
    promotionApplicationService.priceDifferenceDiscountShare.mockResolvedValue(0.5);
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '30.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
    });

    await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -20 }) as never,
      changedAt: CHANGED_AT,
    });

    expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({ creditNet: 5, creditGross: 5 }),
    );
  });

  it('charges the frozen remaining delta when the advance period was already invoiced', async () => {
    periodInvoiced = true;

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({
        currentPeriodNet: 100,
        periodDeltaNet: 20,
      }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('charged');
    expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        adjustmentNet: '10.0000',
        adjustmentKind: CONFIG_CHANGE_ADJUSTMENT_KINDS.CHARGE,
      }),
    );
  });

  it('issues a partial credit when the period is invoiced even if an unrelated adjustment OP is open', async () => {
    // Period charge already billed; leftover adjustment OP alone must not take the OP-credit path.
    periodInvoiced = true;
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-1',
      balanceDue: '30.00',
      currency: 'EUR',
      createdAt: PERIOD_START,
      issuedAt: PERIOD_START,
      // Accumulated invoices may stamp a different subscription_id; resolution is the repository's job.
      subscriptionId: 'sub-other',
    });

    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(true) as never,
      change: buildChange({
        currentPeriodNet: 100,
        periodDeltaNet: -20,
      }) as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('credited');
    expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: 'inv-1',
        creditNet: 10,
        reason: CONFIG_CHANGE_CREDIT_REASON,
        sourceRef: 'config_change:change-1',
      }),
    );
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
  });

  it('skips billing when the accepted disclaimer snapshot is missing', async () => {
    const outcome = await service.apply({
      subscription: subscription as never,
      plan: buildPlan(false) as never,
      change: { id: 'change-1', subscriptionId: 'sub-1' } as never,
      changedAt: CHANGED_AT,
    });

    expect(outcome).toBe('none');
    expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    expect(subscriptionsRepository.update).not.toHaveBeenCalled();
  });

  describe('line texts in the document language', () => {
    const languages = { forCustomer: jest.fn() };
    const localized = new SubscriptionConfigChangeBillingService(
      openPositionsRepository as never,
      subscriptionsRepository as never,
      invoicesRepository as never,
      invoiceCreditDocumentsRepository as never,
      customerProfilesRepository as never,
      taxCalculationService as never,
      invoiceTaxContextService as never,
      promotionApplicationService as never,
      billingIssuerConfig as never,
      invoicePdfService as never,
      billingEmailPublisher as never,
      auditLog as never,
      dataSource as never,
      documentSettlementService as never,
      chargePeriods as never,
      billingNotificationPublisher as never,
      undefined,
      undefined,
      languages as never,
    );

    it('writes the adjustment position in the customer language', async () => {
      languages.forCustomer.mockResolvedValue('de');

      await localized.apply({
        subscription: subscription as never,
        plan: buildPlan(false) as never,
        change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -100 }) as never,
        changedAt: CHANGED_AT,
      });

      expect(languages.forCustomer).toHaveBeenCalledWith('user-1');
      expect(openPositionsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
        expect.objectContaining({ description: 'Konfigurationsänderung change-1 (SUB-1)' }),
      );
    });

    it('writes the credit note line in the language of the corrected invoice', async () => {
      // The customer switched to English after the German invoice was issued: the correction stays German.
      languages.forCustomer.mockResolvedValue('en');
      invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        language: 'de',
        balanceDue: '30.00',
        currency: 'EUR',
        createdAt: PERIOD_START,
        issuedAt: PERIOD_START,
      });

      await localized.apply({
        subscription: subscription as never,
        plan: buildPlan(true) as never,
        change: buildChange({ currentPeriodNet: 100, periodDeltaNet: -20 }) as never,
        changedAt: CHANGED_AT,
      });

      expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).toHaveBeenCalledWith(
        expect.objectContaining({
          language: 'de',
          description: 'Erstattung für Konfigurationsänderung change-1 (SUB-1)',
        }),
      );
      expect(invoicePdfService.generatePartialCreditDocumentAndStore.mock.calls[0][8]).toBe(
        'Erstattung für Konfigurationsänderung change-1 (SUB-1)',
      );
    });
  });

  it.each([20, -20])(
    'a voided and not replaced period is neither charged nor credited (%s)',
    async (periodDeltaNet) => {
      periodInvoiced = true;
      invoicesRepository.findVoidedPeriodInvoice.mockResolvedValueOnce({ id: 'inv-void' });
      invoicesRepository.findLatestBillableBySubscription.mockResolvedValueOnce(null);

      const outcome = await service.apply({
        subscription: subscription as never,
        plan: buildPlan(true) as never,
        change: buildChange({ currentPeriodNet: 100, periodDeltaNet }) as never,
        changedAt: CHANGED_AT,
      });

      expect(outcome).toBe('none');
      expect(openPositionsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
      expect(invoiceCreditDocumentsRepository.createUniqueBySourceRef).not.toHaveBeenCalled();
    },
  );
});
