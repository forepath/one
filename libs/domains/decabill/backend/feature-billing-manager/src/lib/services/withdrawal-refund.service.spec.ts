import { BILLING_BASE_PRICE_CONFIG_KEY } from '../catalog/constants/period-price.constants';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { PaymentRefundStatus } from '../entities/payment-refund.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import { SubscriptionStatus } from '../entities/subscription.entity';

import { PricingService } from './pricing.service';
import { ProviderCatalogUnavailableException } from './provider-server-types.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

describe('WithdrawalRefundService', () => {
  const servicePlansRepository = { findByIdOrThrow: jest.fn() };
  const pricingService = { calculate: jest.fn() };
  const taxCalculationService = { computeLines: jest.fn() };
  const invoiceTaxContextService = {
    resolveForUser: jest.fn().mockResolvedValue({
      treatment: { taxMode: 'domestic_vat', taxCountryCode: 'DE', chargeVat: true },
      forceChargeNonEuIssuerEuB2b: false,
    }),
  };
  const invoicesRepository = {
    findLatestBillableBySubscription: jest.fn(),
    findBillableWithCorrections: jest.fn(),
    update: jest.fn(),
  };
  const invoiceLineItemsRepository = {
    findByInvoiceId: jest.fn().mockResolvedValue([{ lineNet: 100, taxRate: 19 }]),
  };
  const dataSource = { transaction: jest.fn((run: (manager: unknown) => unknown) => run({})) };
  const documentSettlementService = { apply: jest.fn() };
  const invoiceCreditDocumentsRepository = {
    findBySourceRef: jest.fn(),
    findByInvoiceId: jest.fn().mockResolvedValue([]),
    create: jest.fn(),
  };
  const paymentAttemptsRepository = { findLatestSucceededByInvoiceId: jest.fn() };
  const paymentRefundsRepository = { create: jest.fn(), update: jest.fn() };
  const paymentProcessorFactory = { getProcessor: jest.fn() };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const billingIssuerConfig = { getConfig: jest.fn().mockReturnValue({ name: 'Issuer' }) };
  const invoicePdfService = {
    generatePartialCreditDocumentAndStore: jest.fn().mockResolvedValue({
      storageKey: 'credit.pdf',
      documentNumber: 'CN-001',
    }),
  };
  const billingEmailPublisher = { publishPartialCreditDocument: jest.fn() };
  const auditLog = { log: jest.fn() };
  const subscriptionItemsRepository = {
    findBySubscription: jest.fn().mockResolvedValue([]),
  };
  const providerServerTypesService = {
    getServerTypes: jest.fn().mockResolvedValue([
      { id: 'cx11', priceMonthly: 4.15 },
      { id: 'cpx11', priceMonthly: 6.49 },
    ]),
  };
  const service = new WithdrawalRefundService(
    servicePlansRepository as never,
    subscriptionItemsRepository as never,
    providerServerTypesService as never,
    pricingService as never,
    taxCalculationService as never,
    invoiceTaxContextService as never,
    invoicesRepository as never,
    invoiceLineItemsRepository as never,
    invoiceCreditDocumentsRepository as never,
    paymentAttemptsRepository as never,
    paymentRefundsRepository as never,
    paymentProcessorFactory as never,
    customerProfilesRepository as never,
    billingIssuerConfig as never,
    invoicePdfService as never,
    billingEmailPublisher as never,
    auditLog as never,
    dataSource as never,
    documentSettlementService as never,
  );
  const subscription = {
    id: 'sub-1',
    number: 'SUB-001',
    userId: 'user-1',
    planId: 'plan-1',
    status: SubscriptionStatus.ACTIVE,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    currentPeriodStart: new Date('2024-01-01T00:00:00Z'),
    currentPeriodEnd: new Date('2024-02-01T00:00:00Z'),
  };
  const plan = {
    id: 'plan-1',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    billInAdvance: true,
    autoRecalculatePriceDaily: false,
    basePrice: '100',
    marginPercent: '0',
    marginFixed: '0',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    servicePlansRepository.findByIdOrThrow.mockResolvedValue(plan);
    pricingService.calculate.mockReturnValue({ totalPrice: 100 });
    taxCalculationService.computeLines.mockReturnValue({ totalGross: 119 });
    customerProfilesRepository.findByUserId.mockResolvedValue({ id: 'buyer-1' });
    paymentRefundsRepository.create.mockResolvedValue({ id: 'refund-1' });
    invoiceCreditDocumentsRepository.create.mockResolvedValue({ id: 'credit-1' });
    invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([{ lineNet: 100, taxRate: 19 }]);
    dataSource.transaction.mockImplementation((run: (manager: unknown) => unknown) => run({}));
    invoicesRepository.findBillableWithCorrections.mockResolvedValue([]);
  });

  it('returns not_applicable when withdrawn at period end', async () => {
    const result = await service.applyProvisionedWithdrawalRefund(
      subscription as never,
      new Date('2024-02-01T00:00:00Z'),
    );

    expect(result).toEqual({ paymentRefundStatus: 'not_applicable' });
    expect(invoicesRepository.findLatestBillableBySubscription).not.toHaveBeenCalled();
  });

  it('does not credit a withdrawal twice when the job runs again', async () => {
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({ id: 'inv-1', invoiceNumber: 'INV-001' });
    invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValueOnce({ id: 'credit-1', creditNet: '51.61' });

    expect(
      await service.applyProvisionedWithdrawalRefund(subscription as never, new Date('2024-01-16T00:00:00Z')),
    ).toEqual({ paymentRefundStatus: 'not_applicable' });
    expect(invoiceCreditDocumentsRepository.create).not.toHaveBeenCalled();
  });

  describe('a price increase after the invoice of the period', () => {
    const at = new Date('2024-01-16T12:00:00Z');
    const invoiceOf = (id: string, subtotalNet: number) => ({
      id,
      invoiceNumber: id,
      status: InvoiceStatus.ISSUED,
      subtotalNet,
      currency: 'EUR',
      issuedAt: new Date('2024-01-01'),
    });
    const positions = {
      findBySourceRef: jest.fn(),
      sumUnbilledCorrections: jest.fn(),
      createUniqueBySourceRef: jest.fn(),
    };
    const withPositions = Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
      openPositionsRepository: positions,
    }) as WithdrawalRefundService;
    const credits = () =>
      invoiceCreditDocumentsRepository.create.mock.calls.map(([credit]) => [credit.invoiceId, credit.creditNet]);
    const booked = () => positions.createUniqueBySourceRef.mock.calls.map(([position]) => position.adjustmentNet);

    beforeEach(() => {
      // The invoice charged 30, the price is 100 meanwhile: 50 for the unused half of the month.
      invoicesRepository.findLatestBillableBySubscription.mockResolvedValue(invoiceOf('period', 30));
      invoiceCreditDocumentsRepository.findBySourceRef.mockReset().mockResolvedValue(null);
      invoiceCreditDocumentsRepository.findByInvoiceId.mockReset().mockResolvedValue([]);
      documentSettlementService.apply.mockResolvedValue({ becameSettled: false, document: { balanceDue: 0 } });
      positions.findBySourceRef.mockResolvedValue(null);
      positions.sumUnbilledCorrections.mockResolvedValue(0);
    });

    it('credits the rest on the invoice of the increase', async () => {
      invoicesRepository.findBillableWithCorrections.mockResolvedValue([
        invoiceOf('increase', 40),
        invoiceOf('period', 30),
      ]);

      const result = await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);

      expect(credits()).toEqual([
        ['period', 30],
        ['increase', 20],
      ]);
      expect(result).toMatchObject({ refundNet: 50, refundGross: 59.5, paymentRefundStatus: 'not_applicable' });
      expect(booked()).toEqual([]);
    });

    it('takes the rest off an increase that is not invoiced yet, never more than that', async () => {
      positions.sumUnbilledCorrections.mockResolvedValueOnce(35).mockResolvedValueOnce(12);
      await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);
      await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);

      expect(booked()).toEqual(['-20.0000', '-12.0000']);
    });

    it('never credits more than the invoice has left after earlier credit notes', async () => {
      invoiceCreditDocumentsRepository.findByInvoiceId.mockResolvedValue([{ creditNet: '25.00' }]);
      await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);

      expect(credits()).toEqual([['period', 5]]);
    });

    it('continues where a failed run stopped', async () => {
      invoicesRepository.findBillableWithCorrections.mockResolvedValue([invoiceOf('increase', 40)]);
      invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValueOnce({ id: 'credit-1', creditNet: '30.00' });
      await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);

      expect(credits()).toEqual([['increase', 20]]);

      // The rest was taken off already.
      invoicesRepository.findBillableWithCorrections.mockResolvedValue([]);
      positions.sumUnbilledCorrections.mockResolvedValue(35);
      positions.findBySourceRef.mockResolvedValue({ id: 'position-1' });
      await withPositions.applyProvisionedWithdrawalRefund(subscription as never, at);

      expect(booked()).toEqual([]);
    });
  });

  describe('setup fees', () => {
    const at = new Date('2024-01-16T12:00:00Z');
    const fee = (id: string, invoiceRefId: string | null) => ({ id, invoiceRefId, adjustmentNet: '25.0000' });
    const refund = async (positions: object[], invoice: object | null = { id: 'inv-1', invoiceNumber: 'INV-1' }) => {
      const openPositionsRepository = {
        findSetupFees: jest.fn().mockResolvedValue(positions),
        deleteUnbilled: jest.fn(),
      };
      const creditInvoice = jest.fn();
      const refunds = Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
        openPositionsRepository,
        creditInvoice,
        invoicesRepository: { ...invoicesRepository, findById: jest.fn().mockResolvedValue(invoice) },
      });

      await refunds.refundSetupFees(subscription, at);

      return { openPositionsRepository, creditInvoice };
    };

    it('credits an invoiced setup fee in full, whatever time was used', async () => {
      const { creditInvoice, openPositionsRepository } = await refund([fee('position-1', 'inv-1')]);

      expect(creditInvoice).toHaveBeenCalledWith(
        subscription,
        expect.objectContaining({ id: 'inv-1' }),
        25,
        at,
        'setupFeeRefund',
        'withdrawal_setup:position-1',
      );
      expect(openPositionsRepository.deleteUnbilled).not.toHaveBeenCalled();
    });

    it('drops a setup fee that was not invoiced yet', async () => {
      const { creditInvoice, openPositionsRepository } = await refund([fee('position-1', null)]);

      expect(openPositionsRepository.deleteUnbilled).toHaveBeenCalledWith('position-1');
      expect(creditInvoice).not.toHaveBeenCalled();
    });

    it('credits nothing twice and nothing on a voided invoice', async () => {
      invoiceCreditDocumentsRepository.findBySourceRef.mockResolvedValueOnce({ id: 'credit-1' });
      expect((await refund([fee('position-1', 'inv-1')])).creditInvoice).not.toHaveBeenCalled();

      const voided = { id: 'inv-1', invoiceNumber: 'INV-1', status: InvoiceStatus.VOID };

      expect((await refund([fee('position-1', 'inv-1')], voided)).creditInvoice).not.toHaveBeenCalled();
    });
  });

  describe('amount', () => {
    const at = new Date('2024-01-16T12:00:00Z');
    const amountOf = async (
      options: { plan?: object; undelivered?: boolean; addons?: object[]; discount?: number; invoice?: null } = {},
    ) => {
      const billing = Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
        subscriptionAddonsRepository: { findBillableBySubscriptionId: async () => options.addons ?? [] },
        promotions: { invoicedDiscountShare: async () => options.discount ?? 0 },
      });

      servicePlansRepository.findByIdOrThrow.mockResolvedValue({ ...plan, ...options.plan });
      invoicesRepository.findLatestBillableBySubscription.mockResolvedValue(
        options.invoice === null ? null : { id: 'inv-1' },
      );

      return (await billing.calculateRefundAmounts(subscription, at, options.undelivered))?.refundNet;
    };

    it('is the unused half of the period', async () => {
      expect(await amountOf()).toBeCloseTo(50, 1);
    });

    it('includes add-ons and leaves out what promotions took off', async () => {
      expect(await amountOf({ addons: [{ unitPriceSnapshot: '20' }] })).toBeCloseTo(60, 1);
      expect(await amountOf({ discount: 0.5 })).toBeCloseTo(25, 1);
    });

    it('is the whole price when the service was never delivered, also for one-time plans', async () => {
      const oneTime = { billingIntervalType: BillingIntervalType.ONCE };

      expect(await amountOf({ undelivered: true })).toBe(100);
      expect(await amountOf({ undelivered: true, plan: oneTime })).toBe(100);
      expect(await amountOf({ plan: oneTime })).toBeUndefined();
    });

    it('is nothing when the whole price was never invoiced', async () => {
      expect(await amountOf({ undelivered: true, invoice: null })).toBeUndefined();
    });

    it('is nothing for plans billed afterwards', async () => {
      expect(await amountOf({ plan: { billInAdvance: false } })).toBeUndefined();
    });
  });

  it('issues the credit with the invoice tax snapshot and settles it on the invoice (unpaid)', async () => {
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-001',
      language: 'de',
      status: InvoiceStatus.ISSUED,
      balanceDue: 119,
      totalGross: 119,
      subtotalNet: 100,
      currency: 'EUR',
      issuedAt: new Date('2024-01-01'),
    });
    documentSettlementService.apply.mockResolvedValue({
      created: true,
      becameSettled: false,
      settlement: { id: 'set-1' },
      document: { id: 'inv-1', balanceDue: 60 },
    });

    const result = await service.applyProvisionedWithdrawalRefund(
      subscription as never,
      new Date('2024-01-16T00:00:00Z'),
    );

    expect(invoicePdfService.generatePartialCreditDocumentAndStore).toHaveBeenCalled();
    expect(invoiceCreditDocumentsRepository.create).toHaveBeenCalledWith(
      // The credit note inherits the language of the credited invoice.
      expect.objectContaining({ reason: 'withdrawal', taxRate: 19, settlementComplete: true, language: 'de' }),
      expect.anything(),
    );
    // ... and so does its line text (stored on the credit note and printed on the PDF).
    expect(invoiceCreditDocumentsRepository.create.mock.calls[0][0].description).toMatch(
      /^Nicht genutzter Abonnementzeitraum \(/,
    );
    expect(invoicePdfService.generatePartialCreditDocumentAndStore.mock.calls[0][8]).toMatch(
      /^Nicht genutzter Abonnementzeitraum \(/,
    );

    const credit = invoiceCreditDocumentsRepository.create.mock.calls[0][0];

    expect(credit.creditGross).toBeCloseTo(credit.creditNet * 1.19, 2);
    expect(credit.creditNet).toBeLessThanOrEqual(100);
    expect(documentSettlementService.apply).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'credit', creditDocumentId: 'credit-1', amount: credit.creditGross }),
      expect.anything(),
    );
    expect(invoicesRepository.update).not.toHaveBeenCalled();
    expect(result.paymentRefundStatus).toBe('not_applicable');
    expect(result.creditNoteNumber).toBe('CN-001');
  });

  it('refunds only the customer credit left after the credit note (paid invoice)', async () => {
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-001',
      status: InvoiceStatus.PAID,
      balanceDue: 0,
      totalGross: 119,
      subtotalNet: 100,
      currency: 'EUR',
      externalPaymentId: 'cs_test',
      paymentProcessor: 'stripe',
      issuedAt: new Date('2024-01-01'),
    });
    documentSettlementService.apply.mockResolvedValue({
      created: true,
      becameSettled: false,
      settlement: { id: 'set-1' },
      document: { id: 'inv-1', balanceDue: -30 },
    });
    paymentAttemptsRepository.findLatestSucceededByInvoiceId.mockResolvedValue({ externalId: 'pi_auto' });

    const refundPayment = jest.fn().mockResolvedValue({ externalRefundId: 're_1' });

    paymentProcessorFactory.getProcessor.mockReturnValue({ refundPayment });

    const result = await service.applyProvisionedWithdrawalRefund(
      subscription as never,
      new Date('2024-01-16T00:00:00Z'),
    );

    expect(refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({ externalCheckoutSessionId: 'pi_auto', amount: 30 }),
    );
    expect(paymentRefundsRepository.update).toHaveBeenCalledWith('refund-1', {
      status: PaymentRefundStatus.SUCCEEDED,
      externalRefundId: 're_1',
    });
    expect(documentSettlementService.apply).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'refund', amount: 30, paymentRefundId: 'refund-1' }),
    );
    expect(result.paymentRefundStatus).toBe('succeeded');
  });

  it('returns failed payment refund status when no payment reference exists', async () => {
    invoicesRepository.findLatestBillableBySubscription.mockResolvedValue({
      id: 'inv-1',
      invoiceNumber: 'INV-001',
      status: InvoiceStatus.PAID,
      balanceDue: 0,
      totalGross: 119,
      subtotalNet: 100,
      currency: 'EUR',
      issuedAt: new Date('2024-01-01'),
    });
    documentSettlementService.apply.mockResolvedValue({
      created: true,
      becameSettled: false,
      settlement: { id: 'set-1' },
      document: { id: 'inv-1', balanceDue: -30 },
    });
    paymentAttemptsRepository.findLatestSucceededByInvoiceId.mockResolvedValue(null);

    const result = await service.applyProvisionedWithdrawalRefund(
      subscription as never,
      new Date('2024-01-16T00:00:00Z'),
    );

    expect(result.paymentRefundStatus).toBe('failed');
    expect(paymentRefundsRepository.create).not.toHaveBeenCalled();
  });

  describe('unreadable provider catalog', () => {
    it('gives no estimate instead of failing, while the refund itself still fails', async () => {
      const unavailable = new ProviderCatalogUnavailableException(
        'hetzner',
        'HETZNER_API_TOKEN environment variable is not set',
      );
      const spy = jest
        .spyOn(service as never, 'calculateRefundAmounts' as never)
        .mockRejectedValue(unavailable as never);

      await expect(service.estimateRefundGross({ id: 'sub-1' } as never)).resolves.toBeUndefined();
      await expect(service.applyProvisionedWithdrawalRefund({ id: 'sub-1' } as never, new Date())).rejects.toBe(
        unavailable,
      );

      spy.mockRestore();
    });
  });

  describe('estimateRefundGross with server-type pricing', () => {
    const periodStart = new Date();

    periodStart.setUTCDate(periodStart.getUTCDate() - 10);
    const periodEnd = new Date();

    periodEnd.setUTCDate(periodEnd.getUTCDate() + 20);

    const pricedSubscription = {
      ...subscription,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
    };
    const pricedPlan = {
      id: 'plan-1',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billInAdvance: true,
      autoRecalculatePriceDaily: false,
      allowCustomerServerTypeSelection: true,
      basePrice: '4.15',
      marginPercent: '0',
      marginFixed: '0',
    };
    const realPricingService = new PricingService();
    const pricingAwareService = new WithdrawalRefundService(
      servicePlansRepository as never,
      subscriptionItemsRepository as never,
      providerServerTypesService as never,
      realPricingService as never,
      {
        computeLines: jest.fn((inputs) => ({
          totalGross: Math.round(inputs[0].unitPriceNet * 119) / 100,
        })),
      } as never,
      invoiceTaxContextService as never,
      invoicesRepository as never,
      invoiceLineItemsRepository as never,
      invoiceCreditDocumentsRepository as never,
      paymentAttemptsRepository as never,
      paymentRefundsRepository as never,
      paymentProcessorFactory as never,
      customerProfilesRepository as never,
      billingIssuerConfig as never,
      invoicePdfService as never,
      billingEmailPublisher as never,
      auditLog as never,
      dataSource as never,
      documentSettlementService as never,
    );

    beforeEach(() => {
      servicePlansRepository.findByIdOrThrow.mockResolvedValue(pricedPlan);
    });

    it('returns different refund estimates for subscriptions with different billingBasePrice snapshots', async () => {
      subscriptionItemsRepository.findBySubscription
        .mockResolvedValueOnce([{ configSnapshot: { [BILLING_BASE_PRICE_CONFIG_KEY]: 4.15, serverType: 'cx11' } }])
        .mockResolvedValueOnce([{ configSnapshot: { [BILLING_BASE_PRICE_CONFIG_KEY]: 6.49, serverType: 'cpx11' } }]);

      const cheaperEstimate = await pricingAwareService.estimateRefundGross(pricedSubscription as never);
      const expensiveEstimate = await pricingAwareService.estimateRefundGross({
        ...pricedSubscription,
        id: 'sub-2',
      } as never);

      expect(cheaperEstimate).toBeDefined();
      expect(expensiveEstimate).toBeDefined();
      expect(expensiveEstimate).toBeGreaterThan(cheaperEstimate!);
      expect(providerServerTypesService.getServerTypes).not.toHaveBeenCalled();
    });

    it('falls back to provider catalog price from serverType when billingBasePrice snapshot is missing', async () => {
      subscriptionItemsRepository.findBySubscription
        .mockResolvedValueOnce([
          {
            configSnapshot: { serverType: 'cx11' },
            serviceType: { provider: 'hetzner', providerDefaults: {} },
          },
        ])
        .mockResolvedValueOnce([
          {
            configSnapshot: { serverType: 'cpx11' },
            serviceType: { provider: 'hetzner', providerDefaults: {} },
          },
        ]);

      const cheaperEstimate = await pricingAwareService.estimateRefundGross(pricedSubscription as never);
      const expensiveEstimate = await pricingAwareService.estimateRefundGross({
        ...pricedSubscription,
        id: 'sub-2',
      } as never);

      expect(cheaperEstimate).toBeDefined();
      expect(expensiveEstimate).toBeDefined();
      expect(expensiveEstimate).toBeGreaterThan(cheaperEstimate!);
      expect(providerServerTypesService.getServerTypes).toHaveBeenCalled();
    });
  });

  it('uses reduced plan tax category when computing refund gross', async () => {
    const periodStart = new Date();

    periodStart.setUTCDate(periodStart.getUTCDate() - 10);
    const periodEnd = new Date();

    periodEnd.setUTCDate(periodEnd.getUTCDate() + 20);

    servicePlansRepository.findByIdOrThrow.mockResolvedValue({
      ...plan,
      taxCategory: 'reduced',
    });
    subscriptionItemsRepository.findBySubscription.mockResolvedValue([]);
    taxCalculationService.computeLines.mockReturnValue({ totalGross: 5.35 });

    const result = await service.estimateRefundGross({
      ...subscription,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
    } as never);

    expect(taxCalculationService.computeLines).toHaveBeenCalledWith(
      [expect.objectContaining({ taxCategory: 'reduced' })],
      expect.objectContaining({
        taxTreatment: expect.objectContaining({ taxMode: 'domestic_vat' }),
      }),
    );
    expect(result).toBe(5.35);
  });
  describe('applyArticleOrderWithdrawalCredit', () => {
    const invoice = {
      id: 'inv-o',
      userId: 'user-1',
      invoiceNumber: 'INV-2026-00001',
      currency: 'EUR',
      totalGross: 134.25,
      balanceDue: 0,
      status: InvoiceStatus.PAID,
      issuedAt: new Date('2026-12-01T00:00:00Z'),
      createdAt: new Date('2026-12-01T00:00:00Z'),
    };

    it('credits the invoice in full, one credit note per tax rate (discounts included), and refunds the payment', async () => {
      invoiceLineItemsRepository.findByInvoiceId.mockResolvedValue([
        { lineNet: 100, lineTax: 19, taxRate: 19, inventoryArticleId: 'a1' },
        { lineNet: -10, lineTax: -1.9, taxRate: 19, inventoryArticleId: null },
        { lineNet: 25, lineTax: 1.75, taxRate: 7, inventoryArticleId: 'a2' },
      ]);
      invoicePdfService.generatePartialCreditDocumentAndStore
        .mockResolvedValueOnce({ storageKey: 'c1.pdf', documentNumber: 'CN-1' })
        .mockResolvedValueOnce({ storageKey: 'c2.pdf', documentNumber: 'CN-2' });
      documentSettlementService.apply.mockResolvedValue({
        document: { ...invoice, balanceDue: -134.85 },
        becameSettled: false,
      });
      paymentAttemptsRepository.findLatestSucceededByInvoiceId.mockResolvedValue({ externalId: 'pi_1' });
      paymentProcessorFactory.getProcessor.mockReturnValue({
        refundPayment: jest.fn().mockResolvedValue({ externalRefundId: 're_1' }),
      });

      const result = await service.applyArticleOrderWithdrawalCredit({
        invoice: invoice as never,
        orderId: 'order-1',
        orderNumber: 'ORD-2026-00001',
        taxCategoryByArticle: new Map([
          ['a1', 'standard' as never],
          ['a2', 'reduced' as never],
        ]),
        withdrawnAt: new Date('2026-12-09T10:00:00Z'),
      });
      const calls = invoicePdfService.generatePartialCreditDocumentAndStore.mock.calls;

      expect(calls).toHaveLength(2);
      // 19 %: 100 - 10 net, 17.10 tax; 7 %: 25 net, 1.75 tax (reduced category from the article).
      expect([calls[0][6], calls[0][7], calls[0][10]]).toEqual([90, 107.1, 'standard']);
      expect([calls[1][6], calls[1][7], calls[1][10]]).toEqual([25, 26.75, 'reduced']);
      expect(invoiceCreditDocumentsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceId: 'inv-o', reason: 'withdrawal', taxRate: 19, creditGross: 107.1 }),
        expect.anything(),
      );
      // English invoice: English line texts.
      expect(calls[0][8]).toBe('Withdrawal of order ORD-2026-00001');
      expect(result).toEqual(
        expect.objectContaining({
          refundNet: 115,
          refundGross: 133.85,
          creditNoteNumbers: ['CN-1', 'CN-2'],
          paymentRefundStatus: 'succeeded',
        }),
      );
      expect(paymentRefundsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceId: 'inv-o', amount: 133.85, reason: 'withdrawal' }),
      );
    });

    it('does nothing for an invoice without number', async () => {
      await expect(
        service.applyArticleOrderWithdrawalCredit({
          invoice: { ...invoice, invoiceNumber: null } as never,
          orderId: 'order-1',
          orderNumber: 'ORD-1',
          taxCategoryByArticle: new Map(),
          withdrawnAt: new Date(),
        }),
      ).resolves.toEqual({ paymentRefundStatus: 'not_applicable', creditNoteNumbers: [] });
    });
  });
});
