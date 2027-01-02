import { randomUUID } from 'crypto';

import { Logger } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { PRICE_RECALC_ADJUSTMENT_KINDS } from '../utils/price-recalc-billing-source-ref.util';

import { BillingScheduleService } from './billing-schedule.service';
import { InvoiceCreationService } from './invoice-creation.service';
import { MeterBillingService } from './meter-billing.service';
import { PricingService } from './pricing.service';
import { PromotionApplicationService } from './promotion-application.service';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';
import { SubscriptionConfigChangeBillingService } from './subscription-config-change-billing.service';
import { SubscriptionPeriodChargeService } from './subscription-period-charge.service';
import { SubscriptionTeardownService } from './subscription-teardown.service';
import { WithdrawalRefundService } from './withdrawal-refund.service';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const at = (year: number, month: number, day: number, hour = 9, minute = 25, second = 0) =>
  new Date(year, month - 1, day, hour, minute, second);

/**
 * Runs subscriptions through months of the real billing services (due ticks, billing day, price changes, end) with
 * in-memory storage and compares what is charged in total with an independent calculation.
 */
class BillingWorld {
  readonly positions: any[] = [];
  readonly invoices: any[] = [];
  readonly credits: any[] = [];
  readonly subscriptions = new Map<string, any>();
  readonly plans = new Map<string, any>();
  readonly addons: any[] = [];
  readonly redemptions: any[] = [];
  readonly applications: any[] = [];
  /** Meter readings, and the meter of all plans. */
  readonly usage: any[] = [];
  meter: any = null;
  minimum = 0;

  private readonly schedule = new BillingScheduleService();
  private readonly promotions: PromotionApplicationService;
  private readonly charges: SubscriptionChargePeriodService;
  private readonly periodCharges: SubscriptionPeriodChargeService;
  private readonly invoiceCreation: InvoiceCreationService;
  private readonly settlement: SubscriptionConfigChangeBillingService;
  private readonly teardown: SubscriptionTeardownService;

  constructor() {
    const isCharge = (position: any) => position.adjustmentNet == null;
    const openPositions: any = {
      create: async (dto: any) => {
        const position = { id: randomUUID(), adjustmentNet: null, currency: 'EUR', createdAt: new Date(), ...dto };

        this.positions.push(position);

        return position;
      },
      createUniqueBySourceRef: async (dto: any) => ({ entity: await openPositions.create(dto), created: true }),
      findBySourceRef: async (ref: string) => this.positions.find((position) => position.sourceRef === ref) ?? null,
      findSetupFees: async () => [],
      findUnbilledPeriodCharges: async (id: string) =>
        this.positions
          .filter((position) => position.subscriptionId === id && !position.invoiceRefId && isCharge(position))
          .map((position) => ({ ...position })),
      findChargedUntil: async (id: string) =>
        this.positions
          .filter((position) => position.subscriptionId === id && isCharge(position))
          .reduce((latest: Date | null, { billUntil }) => (!latest || billUntil > latest ? billUntil : latest), null),
      hasBilledPeriodCharge: async (id: string) =>
        this.positions.some(
          (position) => position.subscriptionId === id && position.invoiceRefId && isCharge(position),
        ),
      extendUnbilled: async (id: string, from: Date, billUntil: Date) => {
        const position = this.positions.find((row) => row.id === id && !row.invoiceRefId && +row.billUntil === +from);

        if (position) {
          position.billUntil = billUntil;
        }

        return position != null;
      },
      sumUnbilledCorrections: async (id: string) =>
        this.positions
          .filter((row) => row.subscriptionId === id && !row.invoiceRefId && !isCharge(row))
          .reduce((sum, row) => sum + Number(row.adjustmentNet), 0),
      limitUnbilledPeriodCharges: async (id: string, billUntil: Date) => {
        this.positions
          .filter((row) => row.subscriptionId === id && !row.invoiceRefId && isCharge(row) && row.billUntil > billUntil)
          .forEach((row) => (row.billUntil = billUntil));
      },
      markPeriodChargeBilled: async (id: string, invoiceRefId: string, billUntil: Date) => {
        Object.assign(
          this.positions.find((position) => position.id === id),
          { invoiceRefId, billUntil },
        );
      },
      markManyBilled: async (ids: string[], invoiceRefId: string) => {
        this.positions
          .filter(({ id }) => ids.includes(id))
          .forEach((position) => (position.invoiceRefId = invoiceRefId));
      },
    };
    const subscriptions: any = {
      findByIdOrThrow: async (id: string) => this.subscriptions.get(id),
      update: async (id: string, dto: any) => Object.assign(this.subscriptions.get(id), dto),
    };
    const items: any = {
      // Delivered when it was ordered.
      findBySubscription: async (id: string) => [
        {
          id: `item-${id}`,
          provisioningStatus: 'active',
          provisionedAt: this.subscriptions.get(id).createdAt,
          createdAt: this.subscriptions.get(id).createdAt,
        },
      ],
    };
    const findPlan = async (id: string) => this.plans.get(id);
    const plans: any = { findByIdOrThrow: findPlan, findById: findPlan };
    const invoiceRows: any = {
      findLatestBySubscription: async (id: string) =>
        [...this.invoices].reverse().find((invoice) => invoice.subscriptionId === id) ?? null,
      // As the real lookup: the invoice that charged a period, else one with corrections only.
      findLatestBillableBySubscription: async (id: string) => {
        const newest = [...this.invoices].reverse().filter(({ status }) => status !== 'void');
        const voided = invoiceRows.voidedPeriodInvoice(id);

        if (voided) {
          return newest.find(({ replaces }) => replaces === voided.id) ?? null;
        }

        const charged = (invoice: any, periodOnly: boolean) =>
          this.positions.some(
            (row) => row.subscriptionId === id && row.invoiceRefId === invoice.id && (!periodOnly || isCharge(row)),
          );

        return newest.find((invoice) => charged(invoice, true)) ?? newest.find((invoice) => charged(invoice, false));
      },
      voidedPeriodInvoice: (id: string) => {
        const [latest] = this.positions
          .filter((row) => row.subscriptionId === id && row.invoiceRefId && isCharge(row))
          .sort((a, b) => +b.billUntil - +a.billUntil);
        const invoice = this.invoices.find((row) => row.id === latest?.invoiceRefId);

        return invoice?.status === 'void' ? invoice : null;
      },
      findVoidedPeriodInvoice: async (id: string) => invoiceRows.voidedPeriodInvoice(id),
      findBillableWithCorrections: async (id: string, since: Date) =>
        [...this.invoices]
          .reverse()
          .filter(({ status }) => status !== 'void')
          .filter((invoice) =>
            this.positions.some(
              (row) =>
                row.subscriptionId === id &&
                row.invoiceRefId === invoice.id &&
                Number(row.adjustmentNet) > 0 &&
                row.createdAt >= since,
            ),
          ),
    };
    const addonRows: any = {
      findBillableBySubscriptionId: async (id: string) => this.addons.filter((row) => row.subscriptionId === id),
    };
    const meters = new MeterBillingService(
      plans,
      { findByPlanId: async () => (this.meter ? [{ meterId: this.meter.id, meter: this.meter }] : []) } as any,
      { findByServiceTypeId: async () => [] } as any,
      { findByAddonIds: async () => [] } as any,
      addonRows,
      { findMeteredForSubscription: async () => this.usage } as any,
    );
    // One EUR is 1.1 USD or 160 JPY.
    const currencyPricing: any = {
      planPeriodNet: async ({ currency, plan }: any) =>
        currency === 'JPY' ? Math.round(Number(plan.basePrice) * 160) : Number(plan.basePrice) * 1.1,
    };
    const promotions = (this.promotions = new PromotionApplicationService(
      {
        findActiveBySubscription: async (id: string) =>
          this.redemptions
            .filter((row) => row.subscriptionId === id && row.status === 'active')
            .map((row) => ({ ...row, subscription: this.subscriptions.get(id) })),
        findByIdOrThrow: async (id: string) => ({ ...this.redemptions.find((row) => row.id === id) }),
        update: async (id: string, patch: any) =>
          Object.assign(
            this.redemptions.find((row) => row.id === id),
            patch,
          ),
      } as any,
      {
        findByInvoiceId: async (invoiceId: string) =>
          this.applications
            .filter((row) => row.invoiceId === invoiceId)
            .map((row) => ({ ...row, redemption: this.redemptions.find(({ id }) => id === row.redemptionId) })),
      } as any,
    ));
    const tax: any = {
      computeLines: (lines: any[]) => {
        const net = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0);

        return { subtotalNet: net, taxTotal: 0, totalGross: net };
      },
    };
    const taxContext: any = { resolveForUser: async () => ({ treatment: {} }) };
    const linesOf = (invoiceId: string) =>
      this.invoices
        .find(({ id }) => id === invoiceId)
        .lines.map((line: any) => ({ lineNet: line.unitPriceNet, taxRate: 0 }));

    this.charges = new SubscriptionChargePeriodService(invoiceRows, items, openPositions);
    this.periodCharges = new SubscriptionPeriodChargeService(
      openPositions,
      subscriptions,
      this.schedule,
      { publishPeriodCharged: jest.fn(), publishSubscription: jest.fn() } as any,
      meters,
      this.charges,
    );
    this.invoiceCreation = new InvoiceCreationService(
      subscriptions,
      plans,
      new PricingService(),
      {
        createAndIssue: async (params: any) => {
          const invoice = {
            id: randomUUID(),
            invoiceNumber: `I-${this.invoices.length + 1}`,
            subscriptionId: params.subscriptionId,
            status: 'issued',
            currency: params.currency ?? 'EUR',
            createdAt: new Date(),
            subtotalNet: params.lineInputs.reduce((sum: number, line: any) => sum + line.unitPriceNet, 0),
            lines: params.lineInputs,
            servicePeriod: params.servicePeriod,
            servicePeriodStart: params.servicePeriod?.start,
            servicePeriodEnd: params.servicePeriod?.end,
          };

          this.invoices.push(invoice);
          this.applications.push(
            ...(params.promotionApplications ?? []).map((row: any) => ({ ...row, invoiceId: invoice.id })),
          );

          return { invoiceRefId: invoice.id, invoiceNumber: invoice.invoiceNumber };
        },
      } as any,
      { findBySubscriptionId: async () => [] } as any,
      openPositions,
      items,
      { getServerTypes: async () => [] } as any,
      promotions,
      this.charges,
      tax,
      taxContext,
      addonRows,
      meters,
      { raiseForSubscriptionPeriod: async () => undefined } as any,
      currencyPricing,
      { meetsMinCheckoutPayment: async (amount: number) => amount >= this.minimum } as any,
    );
    // The minimum payable amount is an environment setting for EUR.
    (this.invoiceCreation as any).meetsMinCheckoutPayment = async (amount: number) => amount >= this.minimum;
    this.settlement = new SubscriptionConfigChangeBillingService(
      openPositions,
      subscriptions,
      invoiceRows,
      {
        findBySourceRef: async (ref: string) => this.credits.find((credit) => credit.sourceRef === ref) ?? null,
        findByInvoiceId: async (id: string) => this.credits.filter(({ invoiceId }) => invoiceId === id),
        createUniqueBySourceRef: async (dto: any) => {
          this.credits.push(dto);

          return { created: true, entity: { id: randomUUID(), ...dto } };
        },
      } as any,
      { findByUserId: async () => ({}) } as any,
      tax,
      taxContext,
      promotions,
      { getConfig: () => ({}) } as any,
      { generatePartialCreditDocumentAndStore: async () => ({ storageKey: 'k', documentNumber: 'C' }) } as any,
      { publishPartialCreditDocument: async () => undefined } as any,
      { log: async () => undefined } as any,
      {
        getRepository: () => ({
          find: async ({ where }: any) => linesOf(where.invoiceId),
        }),
        transaction: async () => null,
      } as any,
      {} as any,
      this.charges,
    );
    const refunds = new WithdrawalRefundService(
      plans,
      items,
      { getServerTypes: async () => [] } as any,
      new PricingService(),
      tax,
      taxContext,
      invoiceRows,
      { findByInvoiceId: async (invoiceId: string) => linesOf(invoiceId) } as any,
      {
        findBySourceRef: async (ref: string) => this.credits.find((credit) => credit.sourceRef === ref) ?? null,
        findByInvoiceId: async (id: string) => this.credits.filter(({ invoiceId }) => invoiceId === id),
        create: async (dto: any) => {
          this.credits.push(dto);

          return { id: randomUUID(), ...dto };
        },
      } as any,
      {} as any,
      {} as any,
      {} as any,
      { findByUserId: async () => ({}) } as any,
      { getConfig: () => ({}) } as any,
      { generatePartialCreditDocumentAndStore: async () => ({ storageKey: 'k', documentNumber: 'C' }) } as any,
      { publishPartialCreditDocument: async () => undefined } as any,
      { log: async () => undefined } as any,
      { transaction: async (work: any) => await work({}) } as any,
      { apply: async () => ({ document: { balanceDue: 0 }, becameSettled: false }) } as any,
      undefined,
      undefined,
      undefined,
      undefined,
      currencyPricing,
      addonRows,
      promotions,
      openPositions,
    );

    this.teardown = new SubscriptionTeardownService(
      subscriptions,
      items,
      plans,
      {} as any,
      openPositions,
      {} as any,
      {} as any,
      refunds,
      { publishSubscription: () => undefined } as any,
      {
        publishSubscriptionWithdrawn: async () => undefined,
        publishSubscriptionCanceled: async () => undefined,
      } as any,
      { teardownForSubscription: async () => undefined } as any,
      {} as any,
      this.charges,
    );
    (this.teardown as any).releaseLeasedLabels = async () => undefined;
  }

  redeem(subscriptionId: string, promotion: any, extra: any = {}): void {
    this.redemptions.push({
      id: randomUUID(),
      subscriptionId,
      codeSnapshot: 'CODE',
      status: 'active',
      remainingBillingPeriods: null,
      remainingAmountNet: null,
      coveredUntil: null,
      promotion: { isActive: true, applicablePlanIds: null, advantageConfig: {}, ...promotion },
      ...extra,
    });
  }

  /** An admin voids an invoice: what it charged is given back in full. */
  async voidInvoice(invoice: any): Promise<void> {
    invoice.status = 'void';
    await this.promotions.revertPromotionApplicationsForInvoice(invoice.id);
  }

  /** Statutory withdrawal, or an instant cancellation by an admin, through the real end of a subscription. */
  async stop(id: string, how: 'withdrawal' | 'instant_cancel'): Promise<void> {
    const subscription = this.subscriptions.get(id);

    if (how === 'withdrawal') {
      Object.assign(subscription, { withdrawnAt: new Date(), withdrawPhase: 'withdrawal_period' });
      await this.teardown.processWithdrawal(id);
    } else {
      subscription.instantCanceledAt = new Date();
      await this.teardown.processInstantCancel(id);
    }

    subscription.canceled = true;
  }

  async order(plan: any, price: number, id: string = randomUUID()): Promise<string> {
    const row = {
      id: `plan-${id}`,
      name: 'Plan',
      billingIntervalValue: 1,
      billInAdvance: false,
      marginFixed: '0',
      marginPercent: '0',
      taxCategory: 'standard',
      ...plan,
      basePrice: String(price),
    };
    const now = new Date();
    const schedule = this.schedule.calculateSchedule(
      row.billingIntervalType,
      row.billingIntervalValue,
      row.billingDayOfMonth,
      now,
    );
    const subscription = {
      id,
      number: id,
      userId: 'user',
      planId: row.id,
      // The row is written a moment after its schedule was calculated.
      createdAt: new Date(now.getTime() + 5),
      currentPeriodStart: schedule.currentPeriodStart,
      currentPeriodEnd: schedule.oneTime ? null : schedule.currentPeriodEnd,
      nextBillingAt: schedule.nextBillingAt,
    };

    this.plans.set(row.id, row);
    this.subscriptions.set(id, subscription);

    if (row.billInAdvance || schedule.oneTime) {
      await this.periodCharges.recordOpenPositionForPeriod(
        subscription as any,
        row,
        schedule.oneTime ? now : schedule.currentPeriodEnd,
        schedule.currentPeriodStart,
        schedule.currentPeriodEnd,
      );
    }

    return id;
  }

  /** Runs the due ticks hourly and the invoice run on the customer's billing day until `until`. */
  async runUntil(until: Date, options: { billingDay?: number; step?: number } = {}): Promise<void> {
    const step = options.step ?? 6 * HOUR;

    while (Date.now() < until.getTime()) {
      const next = new Date(Math.min(Date.now() + step, until.getTime()));
      const newDay = next.getDate() !== new Date().getDate();

      jest.setSystemTime(next);
      await this.tick();

      if (newDay && next.getDate() === options.billingDay) {
        await this.billNow();
      }
    }
  }

  async tick(): Promise<void> {
    for (const subscription of this.subscriptions.values()) {
      if (!subscription.canceled && subscription.nextBillingAt && subscription.nextBillingAt <= new Date()) {
        await this.periodCharges.processDueBilling(subscription, this.plans.get(subscription.planId));
      }
    }
  }

  async billNow(): Promise<void> {
    const waiting = this.positions.filter((position) => !position.invoiceRefId).map((position) => ({ ...position }));

    await this.invoiceCreation.createAccumulatedInvoice('user', waiting);
  }

  async manualInvoice(id: string): Promise<void> {
    await this.invoiceCreation.createInvoice(id, 'user');
  }

  /** `addons`: price per period of add-ons booked (or cancelled, negative) with the change. */
  async changePrice(id: string, price: number, addons = 0): Promise<void> {
    const subscription = this.subscriptions.get(id);
    const plan = this.plans.get(subscription.planId);
    const ref = randomUUID();
    const rate = { USD: 1.1, JPY: 160 }[subscription.currency as string] ?? 1;

    await this.settlement.applySettlement({
      subscription,
      plan,
      changedAt: new Date(),
      snapshot: {
        currentPeriodNet: Number(plan.basePrice) * rate,
        periodDeltaNet: (price - Number(plan.basePrice) + addons) * rate,
      },
      primarySourceRef: ref,
      carrySourceRef: `${ref}:carry`,
      adjustmentKinds: PRICE_RECALC_ADJUSTMENT_KINDS,
      creditReason: 'price_recalc',
      description: () => 'Change',
      creditLineDescription: () => 'Change',
      auditProcess: 'test',
      auditIdKey: 'ref',
      auditIdValue: ref,
    });
    plan.basePrice = String(price);
  }

  /** Ends a subscription billed afterwards (as the teardown does). */
  async end(id: string): Promise<void> {
    const subscription = this.subscriptions.get(id);

    subscription.canceled = true;
    subscription.cancelEffectiveAt = new Date();
    this.positions.push({
      id: randomUUID(),
      subscriptionId: id,
      userId: 'user',
      adjustmentNet: null,
      currency: 'EUR',
      skipIfNoBillableAmount: true,
      billFrom: await this.charges.nextChargeStart(subscription),
      billUntil: new Date(),
      createdAt: new Date(),
    });
  }

  get charged(): number {
    const invoiced = this.invoices
      .filter(({ status }) => status !== 'void')
      .reduce((sum, invoice) => sum + invoice.subtotalNet, 0);

    return invoiced - this.credits.reduce((sum, credit) => sum + credit.creditNet, 0);
  }
}

/** Independent price of the time from the first boundary to `until`: each period costs its price by time. */
function expectedCost(
  periods: { start: Date; end: Date; share?: number }[],
  prices: { from: Date; price: number }[],
  until: Date,
): number {
  let cost = 0;

  for (const { start, end, share = 1 } of periods) {
    prices.forEach(({ from, price }, index) => {
      const begin = Math.max(+start, +from);
      const finish = Math.min(+end, +until, +(prices[index + 1]?.from ?? until));

      if (finish > begin) {
        cost += (share * price * (finish - begin)) / (+end - +start);
      }
    });
  }

  return cost;
}

/** Periods between consecutive boundaries; the first one costs `share`. */
const periodsOf = (boundaries: Date[], share: number) =>
  boundaries.slice(1).map((end, index) => ({ start: boundaries[index], end, share: index === 0 ? share : 1 }));

// Many combinations per test: slow on a busy machine, not stuck.
jest.setTimeout(60_000);

describe('Billing over time', () => {
  const { MONTH, YEAR, HOUR: HOURLY, DAY: DAILY, ONCE } = BillingIntervalType;
  let world: BillingWorld;

  beforeEach(() => {
    Logger.overrideLogger(false);
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    jest.setSystemTime(at(2026, 12, 25, 9, 25, 25));
    world = new BillingWorld();
  });

  afterEach(() => jest.useRealTimers());

  const monthly = (year: number, month: number, count: number, step = 1, day = 1) =>
    Array.from({ length: count }, (_, index) => at(year, month + index * step, day));
  const start = at(2026, 12, 25, 9, 25, 25);

  describe.each([true, false])('billed in advance: %s', (billInAdvance) => {
    // Billed until 10 April: advance includes April, arrear ends with March.
    it.each([1, 5, 15, 28])('monthly plan, billing day %i: one price per month, first days by the day', async (day) => {
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 31);
      await world.runUntil(at(2027, 4, 10), { billingDay: day });
      await world.billNow();

      expect(world.charged).toBeCloseTo(7 + 31 * (billInAdvance ? 4 : 3), 2);
    });

    it('several subscriptions on one invoice are each charged once per month', async () => {
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 31, 'a');
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 62, 'b');
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 93, 'c');
      await world.runUntil(at(2027, 4, 10), { billingDay: 3 });

      expect(world.charged).toBeCloseTo(6 * (7 + 31 * (billInAdvance ? 4 : 3)), 2);
    });

    it('plan of three months is billed every three months', async () => {
      await world.order({ billingIntervalType: MONTH, billingIntervalValue: 3, billInAdvance }, 90);
      await world.runUntil(at(2027, 12, 20), { billingDay: 5 });

      // December to March: 66 of 90 days; then March to June, June to September, September to December (and March).
      expect(world.charged).toBeCloseTo(66 + 90 * (billInAdvance ? 4 : 3), 2);
      expect([...world.subscriptions.values()][0].nextBillingAt).toEqual(at(2028, 3, 1));
    });

    it('billing day 31 follows the length of the month', async () => {
      await world.order({ billingIntervalType: MONTH, billingDayOfMonth: 31, billInAdvance }, 31);
      await world.runUntil(at(2027, 5, 20), { billingDay: 5 });

      expect([...world.subscriptions.values()][0].nextBillingAt).toEqual(at(2027, 5, 31));
      // The first period (25 December to 31 January) is longer than a month and costs one price.
      expect(world.charged).toBeCloseTo(31 * (billInAdvance ? 5 : 4), 2);
    });

    it('yearly plan', async () => {
      await world.order({ billingIntervalType: YEAR, billInAdvance }, 365);
      await world.runUntil(at(2029, 1, 20), { billingDay: 5, step: 12 * HOUR });

      expect(world.charged).toBeCloseTo(365 * (billInAdvance ? 3 : 2), 2);
    });

    it.each([
      [HOURLY, 1, HOUR],
      [HOURLY, 6, 6 * HOUR],
      [DAILY, 1, DAY],
      [DAILY, 7, 7 * DAY],
    ])('every %s × %i: each interval is charged once', async (billingIntervalType, billingIntervalValue, length) => {
      await world.order({ billingIntervalType, billingIntervalValue, billInAdvance }, 1);
      const until = at(2027, 2, 10, 12);

      await world.runUntil(until, { billingDay: 5 });
      await world.billNow();

      const wall = (until.getTime() - start.getTime()) / length;

      expect(world.charged).toBeCloseTo(Math.floor(wall) + (billInAdvance ? 1 : 0), 2);
    });

    it('a small amount waits below the minimum and is charged later together with the next periods', async () => {
      world.minimum = 10;
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 3.1);
      await world.runUntil(at(2027, 4, 10), { billingDay: 5 });
      expect(world.charged).toBeCloseTo(10, 2);
      await world.runUntil(at(2027, 9, 10), { billingDay: 5 });
      world.minimum = 0;
      await world.billNow();

      expect(world.charged).toBeCloseTo(0.7 + 3.1 * (billInAdvance ? 9 : 8), 2);
    });

    it('a late tick after an outage charges every missed period once', async () => {
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 31);
      jest.setSystemTime(at(2027, 3, 20));
      await world.tick();
      await world.billNow();

      expect(world.charged).toBeCloseTo(7 + 31 * (billInAdvance ? 3 : 2), 2);
      expect([...world.subscriptions.values()][0].nextBillingAt).toEqual(at(2027, 4, 1));
    });

    it('a due period added while the invoice is created is charged by the next run', async () => {
      const id = await world.order({ billingIntervalType: DAILY, billInAdvance }, 1);

      await world.runUntil(at(2026, 12, 30, 12));
      const waiting = world.positions.map((position) => ({ ...position }));

      await world.runUntil(at(2027, 1, 2, 12));
      await (world as any).invoiceCreation.createAccumulatedInvoice('user', waiting);
      await world.runUntil(at(2027, 1, 10, 12));
      await world.billNow();

      expect(world.subscriptions.get(id).nextBillingAt).toEqual(at(2027, 1, 11, 9, 25, 25));
      expect(world.charged).toBeCloseTo(16 + (billInAdvance ? 1 : 0), 2);
    });

    describe.each([
      ['month', 1, monthly(2027, 1, 6), 7 / 31],
      ['three months', 3, monthly(2027, 3, 3, 3), 66 / 90],
    ])('price changes, interval %s', (_label, billingIntervalValue, boundaries, share) => {
      it.each([
        ['one increase', [[at(2027, 3, 15), 124]]],
        ['one decrease', [[at(2027, 3, 15), 31]]],
        ['in the first period', [[at(2026, 12, 28), 93]]],
        [
          'two in one period',
          [
            [at(2027, 3, 5), 124],
            [at(2027, 3, 21), 40],
          ],
        ],
        ['before the last month was invoiced', [[at(2027, 3, 3), 124]]],
        ['on the due date', [[at(2027, 3, 1), 124]]],
        [
          'many',
          [
            [at(2026, 12, 26), 70],
            [at(2027, 1, 20), 50],
            [at(2027, 1, 25), 90],
            [at(2027, 3, 2), 10],
            [at(2027, 4, 30), 200],
          ],
        ],
      ] as [string, [Date, number][]][])('%s: every day costs the price of that day', async (_name, changes) => {
        const id = await world.order({ billingIntervalType: MONTH, billingIntervalValue, billInAdvance }, 62);

        for (const [when, price] of changes) {
          await world.runUntil(when, { billingDay: 10 });
          await world.changePrice(id, price);
        }

        await world.runUntil(at(2027, 5, 20), { billingDay: 10 });
        await world.billNow();

        // Billed afterwards: ending the subscription charges the running period up to now.
        if (!billInAdvance) {
          await world.end(id);
          await world.billNow();
        }

        const paidUntil = billInAdvance ? boundaries.find((boundary) => boundary > new Date())! : new Date();
        const prices = [{ from: start, price: 62 }, ...changes.map(([from, price]) => ({ from, price }))];

        expect(world.charged).toBeCloseTo(expectedCost(periodsOf([start, ...boundaries], share), prices, paidUntil), 1);
      });
    });

    it('add-ons cost the same share as the plan', async () => {
      const id = await world.order({ billingIntervalType: MONTH, billInAdvance }, 31);

      world.addons.push({ subscriptionId: id, addonId: 'x', addonNameSnapshot: 'X', unitPriceSnapshot: '62' });
      await world.runUntil(at(2027, 3, 10), { billingDay: 5 });

      expect(world.charged).toBeCloseTo(3 * (7 + 31 * (billInAdvance ? 3 : 2)), 2);
    });

    it('one-time plans are charged once, also on an invoice with other subscriptions', async () => {
      await world.order({ billingIntervalType: MONTH, billInAdvance }, 31, 'a');
      const once = await world.order({ billingIntervalType: ONCE, billInAdvance }, 100, 'z');

      await world.runUntil(at(2027, 2, 10), { billingDay: 5 });
      world.positions.push({
        ...world.positions.find((row) => row.subscriptionId === once),
        id: 'x',
        invoiceRefId: null,
      });
      await world.billNow();

      expect(world.charged).toBeCloseTo(100 + 7 + 31 * (billInAdvance ? 2 : 1), 2);
    });
  });

  it('manual invoices of the running period are not charged again', async () => {
    const id = await world.order({ billingIntervalType: MONTH }, 31);

    await world.runUntil(at(2027, 1, 10));
    await world.manualInvoice(id);
    // First period (7) and nine days of January.
    expect(world.charged).toBeCloseTo(7 + 9, 2);
    await world.runUntil(at(2027, 1, 20));
    await world.manualInvoice(id);
    await world.runUntil(at(2027, 3, 10), { billingDay: 5 });

    expect(world.charged).toBeCloseTo(7 + 31 * 2, 2);
  });

  it.each([at(2026, 12, 27), at(2027, 1, 1), at(2027, 1, 3), at(2027, 2, 17)])(
    'ends on %s: used time only',
    async (end) => {
      const id = await world.order({ billingIntervalType: MONTH }, 62);

      await world.runUntil(end, { billingDay: 5 });
      await world.end(id);
      await world.runUntil(at(2027, 4, 10), { billingDay: 5 });

      const boundaries = [start, ...monthly(2027, 1, 4)];

      expect(world.charged).toBeCloseTo(
        expectedCost(periodsOf(boundaries, 7 / 31), [{ from: start, price: 62 }], end),
        1,
      );
    },
  );

  it('ends after a price change in the same period', async () => {
    const id = await world.order({ billingIntervalType: MONTH }, 31);

    await world.runUntil(at(2027, 1, 11), { billingDay: 5 });
    await world.changePrice(id, 62);
    await world.runUntil(at(2027, 1, 21), { billingDay: 5 });
    await world.end(id);
    await world.billNow();

    expect(world.charged).toBeCloseTo(7 + 10 + 20, 2);
  });

  it('switching a plan between the two billing directions neither skips nor repeats time', async () => {
    const id = await world.order({ billingIntervalType: MONTH }, 31);
    const plan = world.plans.get(world.subscriptions.get(id).planId);

    await world.runUntil(at(2027, 1, 20), { billingDay: 5 });
    plan.billInAdvance = true;
    await world.runUntil(at(2027, 2, 20), { billingDay: 5 });
    expect(world.charged).toBeCloseTo(7 + 31 * 2, 2);
    plan.billInAdvance = false;
    await world.runUntil(at(2027, 5, 20), { billingDay: 5 });

    expect(world.charged).toBeCloseTo(7 + 31 * 4, 2);
  });

  it('the invoice names the time it covers', async () => {
    await world.order({ billingIntervalType: MONTH }, 31);
    await world.runUntil(at(2027, 2, 10), { billingDay: 5 });

    expect(world.invoices[1].servicePeriod).toEqual({ start: at(2027, 1, 1), end: at(2027, 2, 1) });
  });

  describe('promotions, price changes and early ends combined', () => {
    const freeUntil = at(2027, 2, 8);
    /** Promotion, its redemption and the part of the price that is left at a time in the period `index`. */
    const promotions: Record<string, [any, any, (day: Date, index: number) => number]> = {
      'no promotion': [null, null, () => 1],
      '25 % for good': [{ advantageType: 'percentage', advantageConfig: { percent: 25 } }, {}, () => 0.75],
      '25 % for one period': [
        { advantageType: 'percentage', advantageConfig: { percent: 25 } },
        { remainingBillingPeriods: 1 },
        (_day, index) => (index < 1 ? 0.75 : 1),
      ],
      '25 % for two periods': [
        { advantageType: 'percentage', advantageConfig: { percent: 25 } },
        { remainingBillingPeriods: 2 },
        (_day, index) => (index < 2 ? 0.75 : 1),
      ],
      'one free period': [
        { advantageType: 'free_billing_periods' },
        { remainingBillingPeriods: 1 },
        (_day, index) => (index < 1 ? 0 : 1),
      ],
      'two free periods': [
        { advantageType: 'free_billing_periods' },
        { remainingBillingPeriods: 2 },
        (_day, index) => (index < 2 ? 0 : 1),
      ],
      '45 free days': [
        { advantageType: 'free_days', advantageConfig: { days: 45 } },
        { benefitStartsAt: start, benefitEndsAt: freeUntil },
        (day) => (day < freeUntil ? 0 : 1),
      ],
    };
    const changeSets: [Date, number][][] = [
      [],
      [[at(2027, 1, 3), 620]],
      [[at(2027, 1, 3), 6.2]],
      [[at(2027, 1, 14), 620]],
      [[at(2027, 1, 14), 6.2]],
      [
        [at(2027, 1, 12), 6.2],
        [at(2027, 1, 15), 310],
      ],
      [
        [at(2027, 1, 12), 310],
        [at(2027, 1, 15), 6.2],
      ],
    ];
    const ends: ([Date, 'withdrawal' | 'instant_cancel'] | null)[] = [
      null,
      [at(2027, 1, 5), 'instant_cancel'],
      [at(2027, 1, 7), 'withdrawal'],
      [at(2027, 1, 20), 'instant_cancel'],
      [at(2027, 1, 20), 'withdrawal'],
      [at(2027, 2, 4), 'instant_cancel'],
      [at(2027, 2, 20), 'instant_cancel'],
    ];
    const cases = [true, false].flatMap((billInAdvance) =>
      Object.keys(promotions).flatMap((promotion) =>
        [
          { billingDay: 1, addon: 0, correctionsApart: false },
          { billingDay: 10, addon: 0, correctionsApart: false },
          { billingDay: 1, addon: 31, correctionsApart: true },
          { billingDay: 10, addon: 31, correctionsApart: true },
        ].map((setup) => ({ billInAdvance, promotion, ...setup })),
      ),
    );

    it.each(cases)(
      'every day costs its price less the promotion ($promotion, in advance: $billInAdvance, billing day $billingDay, add-on $addon, corrections on own invoices: $correctionsApart)',
      async ({ billInAdvance, promotion, billingDay, addon, correctionsApart }) => {
        const [offer, redemption, left] = promotions[promotion];

        for (const changes of changeSets) {
          for (const end of ends) {
            jest.setSystemTime(start);
            world = new BillingWorld();

            const id = await world.order({ billingIntervalType: MONTH, billInAdvance }, 62);
            const events = changes.filter(([when]) => !end || when < end[0]);

            if (offer) {
              world.redeem(id, offer, redemption);
            }

            if (addon) {
              world.addons.push({
                subscriptionId: id,
                addonId: 'x',
                addonNameSnapshot: 'X',
                unitPriceSnapshot: String(addon),
              });
            }

            for (const [when, price] of events) {
              await world.runUntil(when, { billingDay });
              await world.changePrice(id, price);

              if (correctionsApart) {
                await world.billNow();
              }
            }

            if (end) {
              await world.runUntil(end[0], { billingDay });
              await world.stop(id, end[1]);
            }

            await world.runUntil(at(2027, 4, 20), { billingDay });
            await world.billNow();

            const until = end?.[0] ?? (billInAdvance ? at(2027, 5, 1) : at(2027, 4, 1));
            const prices = [
              { from: start, price: 62 + addon },
              ...events.map(([from, price]) => ({ from, price: price + addon })),
            ];
            const expected = periodsOf([start, ...monthly(2027, 1, 5)], 7 / 31).reduce((sum, period, index) => {
              // Split where the free days end.
              const cuts = [period.start, freeUntil, period.end].filter(
                (cut) => cut >= period.start && cut <= period.end,
              );

              return cuts.slice(1).reduce((cost, cut, part) => {
                const share = (period.share * (+cut - +cuts[part])) / (+period.end - +period.start);

                return (
                  cost + left(cuts[part], index) * expectedCost([{ start: cuts[part], end: cut, share }], prices, until)
                );
              }, sum);
            }, 0);
            const difference = Math.abs(world.charged - expected);
            const overcredited = world.invoices.filter(
              (invoice) =>
                world.credits
                  .filter(({ invoiceId }) => invoiceId === invoice.id)
                  .reduce((sum, { creditNet }) => sum + creditNet, 0) >
                invoice.subtotalNet + 0.01,
            );

            // Cents are rounded on every document.
            expect({
              changes,
              end,
              expected,
              charged: world.charged,
              ok: difference < 0.1,
              overcredited,
            }).toMatchObject({
              ok: true,
              overcredited: [],
            });
          }
        }
      },
    );

    it.each(Object.keys(promotions).flatMap((promotion) => [0, 31].map((addon) => ({ promotion, addon }))))(
      'manual invoices in between cost the same ($promotion, add-on $addon)',
      async ({ promotion, addon }) => {
        const [offer, redemption, left] = promotions[promotion];
        const id = await world.order({ billingIntervalType: MONTH }, 62);

        if (offer) {
          world.redeem(id, offer, redemption);
        }

        if (addon) {
          world.addons.push({ subscriptionId: id, addonId: 'x', addonNameSnapshot: 'X', unitPriceSnapshot: '31' });
        }

        for (const day of [at(2027, 1, 5), at(2027, 1, 20), at(2027, 2, 20)]) {
          await world.runUntil(day, { billingDay: 10 });
          await world.manualInvoice(id);
        }

        await world.runUntil(at(2027, 3, 10), { billingDay: 10 });
        await world.stop(id, 'instant_cancel');
        await world.billNow();

        const price = [{ from: start, price: 62 + addon }];
        const expected = periodsOf([start, ...monthly(2027, 1, 4)], 7 / 31).reduce((sum, period, index) => {
          let cost = sum;

          for (let day = period.start; day < period.end; day = new Date(+day + 6 * HOUR)) {
            const end = new Date(+day + 6 * HOUR);
            const share = (period.share * 6 * HOUR) / (+period.end - +period.start);

            cost += left(day, index) * expectedCost([{ start: day, end, share }], price, at(2027, 3, 10));
          }

          return cost;
        }, 0);

        expect(world.invoices.length).toBeGreaterThan(3);
        expect(Math.abs(world.charged - expected)).toBeLessThan(0.1);
      },
    );
  });

  describe('metered usage over time', () => {
    const start = at(2026, 12, 25);
    const readings = Array.from({ length: 80 }, (_, index) => new Date(at(2026, 12, 25, 12).getTime() + index * DAY));
    const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
    /** Readings of the meter from the amount used per day, and what a period uses. */
    const meters: Record<string, [(used: number[]) => number[], (used: number[]) => number]> = {
      sum: [(used) => used, total],
      max: [(used) => used, (used) => Math.max(0, ...used)],
      // A counter that never starts over.
      sum_positive_deltas: [(used) => used.map((_, index) => total(used.slice(1, index + 1))), total],
    };
    const cases = Object.keys(meters).flatMap((aggregator) =>
      ['billing days only', 'manual invoices in between', 'a reading a month'].map((how) => ({ aggregator, how })),
    );

    it.each(cases)(
      'every period is charged once, above its included usage ($aggregator, $how)',
      async ({ aggregator, how }) => {
        const [read, periodUsage] = meters[aggregator];
        const days = how === 'a reading a month' ? readings.filter((day) => day.getDate() === 28) : readings;
        const used = days.map((_, index) => (index === 0 ? 0 : 3 + ((index * 7) % 11)));
        const id = await world.order({ billingIntervalType: MONTH }, 31);

        world.meter = {
          id: 'meter',
          key: 'traffic',
          name: 'Traffic',
          aggregator,
          defaultUnitPriceNet: '2',
          defaultIncludedUsage: '5',
          isActive: true,
        };
        read(used).forEach((value, index) =>
          world.usage.push({
            id: String(index).padStart(3, '0'),
            subscriptionId: id,
            meterId: 'meter',
            attachmentType: 'plan',
            value: String(value),
            periodStart: days[index],
            periodEnd: days[index],
            createdAt: days[index],
          }),
        );

        if (how === 'manual invoices in between') {
          for (const day of [at(2027, 1, 5), at(2027, 1, 20), at(2027, 2, 14)]) {
            await world.runUntil(day, { billingDay: 10 });
            await world.manualInvoice(id);
          }
        }

        await world.runUntil(at(2027, 3, 10), { billingDay: 10 });
        await world.stop(id, 'instant_cancel');
        await world.billNow();

        const bounds = [start, ...monthly(2027, 1, 3), at(2027, 3, 10)];
        const usage = bounds.slice(1).reduce((cost, end, index) => {
          const inPeriod = used.filter((_, day) => days[day] > bounds[index] && days[day] <= end);

          return cost + 2 * Math.max(0, periodUsage(inPeriod) - 5);
        }, 0);
        const plan = expectedCost(
          periodsOf([start, ...monthly(2027, 1, 4)], 7 / 31),
          [{ from: start, price: 31 }],
          at(2027, 3, 10),
        );

        expect(world.charged).toBeCloseTo(plan + usage, 1);
      },
    );
  });

  describe('voided invoices', () => {
    it.each([
      { billInAdvance: true, change: null, end: null },
      { billInAdvance: true, change: null, end: at(2027, 2, 20) },
      { billInAdvance: true, change: 6.2, end: null },
      { billInAdvance: true, change: 620, end: null },
      { billInAdvance: true, change: 6.2, end: at(2027, 2, 20) },
      { billInAdvance: true, change: 620, end: at(2027, 2, 20) },
      { billInAdvance: false, change: null, end: at(2027, 2, 20) },
      { billInAdvance: false, change: 620, end: at(2027, 2, 20) },
    ])(
      'the period of a voided invoice costs nothing, and nothing of it is given back twice ($billInAdvance, $change, $end)',
      async ({ billInAdvance, change, end }) => {
        const id = await world.order({ billingIntervalType: MONTH, billInAdvance }, 62);

        await world.runUntil(at(2027, 2, 3), { billingDay: 2 });
        // In advance: February. Afterwards: the time up to the end of January.
        const voided = world.invoices[world.invoices.length - 1];

        await world.voidInvoice(voided);

        const paid = world.charged;

        await world.runUntil(at(2027, 2, 10), { billingDay: 2 });

        if (change) {
          await world.changePrice(id, change);
        }

        await world.runUntil(end ?? at(2027, 2, 25), { billingDay: 2 });

        if (end) {
          await world.stop(id, 'instant_cancel');
        }

        await world.billNow();

        const february = [
          { from: at(2027, 2, 1, 0, 0), price: 62 },
          ...(change ? [{ from: at(2027, 2, 10), price: change }] : []),
        ];

        expect(voided.subtotalNet).toBeGreaterThan(0);
        expect(world.charged - paid).toBeCloseTo(
          billInAdvance ? 0 : expectedCost(periodsOf(monthly(2027, 2, 2), 1), february, end!),
          1,
        );

        if (!end) {
          // The next period is charged as usual.
          await world.runUntil(at(2027, 3, 3), { billingDay: 2 });
          expect(world.charged - paid).toBeCloseTo(change ?? 62, 1);
        }
      },
    );

    it('a refund goes to the invoice that replaced the voided one', async () => {
      const id = await world.order({ billingIntervalType: MONTH, billInAdvance: true }, 62);

      await world.runUntil(at(2027, 2, 3), { billingDay: 2 });

      const voided = world.invoices[world.invoices.length - 1];
      const replacement = { ...voided, id: 'replacement', createdAt: new Date(), replaces: voided.id };

      await world.voidInvoice(voided);
      world.invoices.push(replacement);
      await world.runUntil(at(2027, 2, 15), { billingDay: 2 });
      await world.stop(id, 'instant_cancel');

      expect(world.credits.map(({ invoiceId }) => invoiceId)).toEqual(['replacement']);
      expect(world.credits[0].creditNet).toBeCloseTo(31, 2);
    });

    it('a promotion for one period is available again after its invoice was voided', async () => {
      const id = await world.order({ billingIntervalType: MONTH, billInAdvance: true }, 62);

      world.redeem(id, { advantageType: 'free_billing_periods' }, { remainingBillingPeriods: 1 });
      await world.billNow();
      expect(world.charged).toBe(0);
      await world.voidInvoice(world.invoices[0]);
      await world.runUntil(at(2027, 2, 3), { billingDay: 2 });

      // January free instead of the first days, February charged.
      expect(world.charged).toBeCloseTo(62, 2);
    });
  });

  it.each([
    ['USD', 1.1, 2, true],
    ['USD', 1.1, 2, false],
    ['JPY', 160, 0, true],
    ['JPY', 160, 0, false],
  ] as const)(
    'charges in %s (rate %s, %i decimals) are kept apart from EUR and in whole minor units (in advance: %s)',
    async (currency, rate, digits, billInAdvance) => {
      const euro = await world.order({ billingIntervalType: MONTH, billInAdvance }, 62);
      const other = await world.order({ billingIntervalType: MONTH, billInAdvance }, 62);

      world.subscriptions.get(other).currency = currency;
      world.positions.filter((row) => row.subscriptionId === other).forEach((row) => (row.currency = currency));

      for (const id of [euro, other]) {
        world.redeem(id, { advantageType: 'percentage', advantageConfig: { percent: 25 } });
      }

      await world.runUntil(at(2027, 1, 14), { billingDay: 5 });

      for (const id of [euro, other]) {
        await world.changePrice(id, 97);
      }

      await world.runUntil(at(2027, 2, 14), { billingDay: 5 });

      for (const id of [euro, other]) {
        await world.changePrice(id, 41);
      }

      await world.runUntil(at(2027, 2, 20), { billingDay: 5 });
      await world.stop(euro, 'instant_cancel');
      await world.stop(other, 'instant_cancel');
      await world.billNow();

      const chargedIn = (code: string) => {
        const invoices = world.invoices.filter((invoice) => invoice.currency === code);
        const credits = world.credits.filter(({ invoiceId }) => invoices.some(({ id }) => id === invoiceId));

        return (
          invoices.reduce((sum, { subtotalNet }) => sum + subtotalNet, 0) -
          credits.reduce((sum, { creditNet }) => sum + creditNet, 0)
        );
      };
      const minor = 10 ** digits;

      expect(world.invoices.every(({ currency: code }) => ['EUR', currency].includes(code))).toBe(true);

      for (const line of world.invoices.filter((row) => row.currency === currency).flatMap((row) => row.lines)) {
        expect(Math.abs(line.unitPriceNet * minor - Math.round(line.unitPriceNet * minor))).toBeLessThan(1e-6);
      }

      for (const { creditNet } of world.credits.filter(
        ({ invoiceId }) => world.invoices.find(({ id }) => id === invoiceId).currency === currency,
      )) {
        expect(Math.abs(creditNet * minor - Math.round(creditNet * minor))).toBeLessThan(1e-6);
      }

      expect(chargedIn('EUR')).toBeGreaterThan(50);
      // Every document rounds to whole minor units.
      expect(Math.abs(chargedIn(currency) - chargedIn('EUR') * rate)).toBeLessThan(0.05 * rate + 8 / minor);
    },
  );

  it.each([true, false])('add-ons booked and cancelled within a period (in advance: %s)', async (billInAdvance) => {
    const start = at(2026, 12, 25);
    const id = await world.order({ billingIntervalType: MONTH, billInAdvance }, 62);

    await world.runUntil(at(2027, 1, 10), { billingDay: 5 });
    await world.changePrice(id, 62, 31);
    world.addons.push({ subscriptionId: id, addonId: 'x', addonNameSnapshot: 'X', unitPriceSnapshot: '31' });
    await world.runUntil(at(2027, 2, 14), { billingDay: 5 });
    await world.changePrice(id, 62, -31);
    world.addons.pop();
    await world.runUntil(at(2027, 3, 20), { billingDay: 5 });
    await world.stop(id, 'instant_cancel');
    await world.billNow();

    expect(world.charged).toBeCloseTo(
      expectedCost(
        periodsOf([start, ...monthly(2027, 1, 4)], 7 / 31),
        [
          { from: start, price: 62 },
          { from: at(2027, 1, 10), price: 93 },
          { from: at(2027, 2, 14), price: 62 },
        ],
        at(2027, 3, 20),
      ),
      1,
    );
  });
});
