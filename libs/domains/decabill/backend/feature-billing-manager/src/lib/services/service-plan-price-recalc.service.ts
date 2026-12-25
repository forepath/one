import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { ignoresInfrastructureBase, planPricingViewFor } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import type { TaxCategory } from '../constants/tax-category.constants';
import { getStatutoryWithdrawalPeriodDays } from '../constants/withdrawal-policy.config';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import type { PlanCommercialPricingSnapshot } from '../queue/plan-price-migrate.payload';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { minBillableAmount, roundCurrencyAmount } from '../utils/currency-amount.util';
import { lineText } from '../utils/line-text.util';
import {
  PLAN_PRICE_MIGRATE_ADJUSTMENT_KINDS,
  PLAN_PRICE_MIGRATE_CREDIT_REASON,
  planPriceMigrateCarrySourceRef,
  planPriceMigratePrimarySourceRef,
} from '../utils/plan-price-migrate-billing-source-ref.util';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import {
  PRICE_RECALC_ADJUSTMENT_KINDS,
  PRICE_RECALC_CREDIT_REASON,
  currencyPriceRecalcCarrySourceRef,
  currencyPriceRecalcPrimarySourceRef,
  priceRecalcCarrySourceRef,
  priceRecalcPrimarySourceRef,
} from '../utils/price-recalc-billing-source-ref.util';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';
import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  resolveServerTypePriceMonthly,
  resolveSubscriptionBillingBaseOverride,
} from '../utils/server-type-billing.utils';
import {
  BILLING_CURRENCY_PRICING_CONFIG_KEY,
  type SubscriptionCurrencyPricingSnapshot,
  extractSubscriptionCurrencyPricing,
  parseSubscriptionCurrencyPricing,
  withSubscriptionCurrencyPricing,
} from '../utils/subscription-currency-pricing.util';

import { InvoiceTaxContextService } from './invoice-tax-context.service';
import type {
  PeriodPriceChangeBillingOutcome,
  PeriodPriceChangeSettlementParams,
} from './period-price-change-billing.types';
import { PricingService } from './pricing.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { SubscriptionConfigChangeBillingService } from './subscription-config-change-billing.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';
import { TaxCalculationService } from './tax-calculation.service';

/**
 * Provider catalogs in another currency (e.g. DigitalOcean in USD) are converted into EUR at today's rate, so their EUR
 * price moves with the exchange rate every day. Changes below this relative threshold are ignored for such plans, so
 * subscriptions are not migrated (and customers not notified) for daily FX noise.
 */
export const FX_CONVERTED_PRICE_RECALC_TOLERANCE = 0.02;

export interface PriceRecalcSubscriptionMigration {
  subscription: SubscriptionEntity;
  planBilling: Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'>;
  userId: string;
  subscriptionNumber?: string;
  productName: string;
  runDate: string;
  /** Currency of the amounts (the subscription currency; missing = EUR). */
  currency?: string;
  oldNet: number;
  oldTax: number;
  oldTotal: number;
  newNet: number;
  newTax: number;
  newTotal: number;
  billingOutcome: PeriodPriceChangeBillingOutcome;
}

export interface ServicePlanPriceRecalcPlanEvent {
  planId: string;
  planName: string;
  runDate: string;
  oldPeriodPriceNet: number | null;
  newPeriodPriceNet: number | null;
  subscriptionsAffected: number;
}

export interface ServicePlanPriceRecalcResult {
  planId: string;
  planName: string;
  planUpdated: boolean;
  oldPeriodPriceNet: number | null;
  newPeriodPriceNet: number | null;
  migrations: PriceRecalcSubscriptionMigration[];
}

export interface ServicePlanPriceRecalcTenantResult {
  planEvents: ServicePlanPriceRecalcPlanEvent[];
  migrationsByUserId: Record<string, PriceRecalcSubscriptionMigration[]>;
}

@Injectable()
export class ServicePlanPriceRecalcService {
  private readonly logger = new Logger(ServicePlanPriceRecalcService.name);

  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly billingService: SubscriptionConfigChangeBillingService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
  ) {}

  async processTenant(runDate: string, changedAt: Date): Promise<ServicePlanPriceRecalcTenantResult> {
    const plans = await this.servicePlansRepository.findAutoRecalculatePriceDaily();
    const planEvents: ServicePlanPriceRecalcPlanEvent[] = [];
    const migrationsByUserId: Record<string, PriceRecalcSubscriptionMigration[]> = {};

    for (const plan of plans) {
      try {
        const result = await this.processPlan(plan, runDate, changedAt);

        if (result.planUpdated) {
          planEvents.push({
            planId: result.planId,
            planName: result.planName,
            runDate,
            oldPeriodPriceNet: result.oldPeriodPriceNet,
            newPeriodPriceNet: result.newPeriodPriceNet,
            subscriptionsAffected: result.migrations.length,
          });
        }

        for (const migration of result.migrations) {
          const list = migrationsByUserId[migration.userId] ?? [];

          list.push(migration);
          migrationsByUserId[migration.userId] = list;
        }
      } catch (error) {
        this.logger.error(`Price recalculation failed for service plan ${plan.id}: ${(error as Error).message}`);
      }
    }

    for (const migration of await this.processCurrencySubscriptions(runDate, changedAt)) {
      const list = migrationsByUserId[migration.userId] ?? [];

      list.push(migration);
      migrationsByUserId[migration.userId] = list;
    }

    return { planEvents, migrationsByUserId };
  }

  /**
   * Daily refresh of subscriptions in currencies other than EUR (EUR-only tenants: one query, nothing else):
   *
   * - `explicit`: the plan's explicit price in the currency was edited (or removed / added) → the new price applies.
   * - `derived`: today's ECB rate moved at least `FX_CONVERTED_PRICE_RECALC_TOLERANCE` away from the frozen rate →
   *   the subscription moves to today's rate (smaller moves are FX noise and ignored).
   *
   * A change is settled and notified like any other price change (same flow, same notice rules). Negotiated
   * (`fixed`, offer) prices are never refreshed. Without a rate nothing changes.
   */
  async processCurrencySubscriptions(runDate: string, changedAt: Date): Promise<PriceRecalcSubscriptionMigration[]> {
    if (!this.subscriptionCurrencyPricing) {
      return [];
    }

    const subscriptions = await this.subscriptionsRepository.findEligibleForCurrencyPriceRecalc();
    const migrations: PriceRecalcSubscriptionMigration[] = [];

    for (const subscription of subscriptions) {
      try {
        const migration = await this.processCurrencySubscription(subscription, runDate, changedAt);

        if (migration) {
          migrations.push(migration);
        }
      } catch (error) {
        this.logger.error(
          `Currency price refresh failed for subscription ${subscription.id}: ${(error as Error).message}`,
        );
      }
    }

    return migrations;
  }

  private async processCurrencySubscription(
    subscription: SubscriptionEntity,
    runDate: string,
    changedAt: Date,
  ): Promise<PriceRecalcSubscriptionMigration | null> {
    const currency = normalizeCurrency(subscription.currency);
    const pricing = this.subscriptionCurrencyPricing;

    if (currency === DEFAULT_CURRENCY || !pricing) {
      return null;
    }

    const plan = planPricingViewFor(
      subscription.plan ?? (await this.servicePlansRepository.findByIdOrThrow(subscription.planId)),
      subscription.priceVariant,
    );
    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
    const stored = extractSubscriptionCurrencyPricing(items);

    if (stored?.source === 'fixed') {
      return null;
    }

    const eurBase = await resolveSubscriptionBillingBaseOverride(items, this.providerServerTypesService);
    let fresh: SubscriptionCurrencyPricingSnapshot | null;

    try {
      fresh = await pricing.buildSnapshot(plan, currency, { eurBase, date: changedAt });
    } catch (error) {
      this.logger.warn(`Keeping the ${currency} price of subscription ${subscription.id}: ${(error as Error).message}`);

      return null;
    }

    if (!fresh) {
      return null;
    }

    if (!stored) {
      // Priced live until now (no snapshot): freeze today's basis without a price change.
      await this.writeCurrencySnapshot(items, fresh);

      return null;
    }

    if (!this.currencySnapshotChanged(stored, fresh)) {
      return null;
    }

    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscription.id);
    const addonTotalNet = activeAddons.reduce((sum, addon) => sum + this.parseAddonPrice(addon), 0);
    const currentPeriodNet = roundCurrencyAmount(
      (await pricing.applySnapshot(plan, eurBase, stored)) + addonTotalNet,
      currency,
    );
    const newPeriodNet = roundCurrencyAmount(
      (await pricing.applySnapshot(plan, eurBase, fresh)) + addonTotalNet,
      currency,
    );
    const periodDeltaNet = roundCurrencyAmount(newPeriodNet - currentPeriodNet, currency);

    if (Math.abs(periodDeltaNet) < minBillableAmount(currency)) {
      await this.writeCurrencySnapshot(items, fresh);

      return null;
    }

    const remainingPeriodRatio = this.resolveRemainingPeriodRatio(subscription, changedAt);
    const elapsedPeriodRatio = Math.min(1, Math.max(0, 1 - remainingPeriodRatio));
    const immediateAdjustmentNet = await this.resolveImmediateAdjustmentNet({
      plan,
      subscriptionId: subscription.id,
      currentPeriodNet,
      periodDeltaNet,
      remainingPeriodRatio,
      elapsedPeriodRatio,
      currency,
    });
    const primarySourceRef = currencyPriceRecalcPrimarySourceRef(runDate, subscription.id);
    const billingOutcome = await this.billingService.applySettlement({
      subscription,
      plan,
      changedAt,
      snapshot: { currentPeriodNet, periodDeltaNet, immediateAdjustmentNet },
      primarySourceRef,
      carrySourceRef: currencyPriceRecalcCarrySourceRef(runDate, subscription.id),
      adjustmentKinds: PRICE_RECALC_ADJUSTMENT_KINDS,
      creditReason: PRICE_RECALC_CREDIT_REASON,
      ...priceChangeLineTexts('priceRecalc', runDate, subscription.number),
      auditProcess: 'subscription.price_recalc.billing',
      auditIdKey: 'priceRecalcRef',
      auditIdValue: primarySourceRef,
    });

    await this.writeCurrencySnapshot(items, fresh);
    await this.subscriptionsRepository.update(subscription.id, { statutoryWithdrawalRestartedAt: changedAt });

    const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);
    const previousTotals = this.computePeriodTotals(currentPeriodNet, plan, taxContext, currency);
    const nextTotals = this.computePeriodTotals(newPeriodNet, plan, taxContext, currency);

    return {
      subscription,
      planBilling: {
        billInAdvance: plan.billInAdvance,
        billingIntervalType: plan.billingIntervalType,
      },
      userId: subscription.userId,
      subscriptionNumber: subscription.number,
      productName: plan.name,
      runDate,
      currency,
      oldNet: currentPeriodNet,
      oldTax: previousTotals.tax,
      oldTotal: previousTotals.total,
      newNet: newPeriodNet,
      newTax: nextTotals.tax,
      newTotal: nextTotals.total,
      billingOutcome,
    };
  }

  /**
   * Currency pricing basis of a non-EUR subscription for a plan price migration: the frozen one (`stored`) and the one
   * after the change (`next`). Derived prices keep their frozen rate (they follow the EUR edit); an explicit price in
   * the currency that was added, edited or removed applies; negotiated (offer) prices stay. Null for EUR (or without
   * the currency pricing service / a stored basis).
   */
  private async commercialCurrencyBasis(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    eurBase: number | undefined,
    items: Array<{ configSnapshot?: Record<string, unknown> }>,
  ): Promise<{
    pricing: SubscriptionCurrencyPricingService;
    stored: SubscriptionCurrencyPricingSnapshot;
    next: SubscriptionCurrencyPricingSnapshot;
    changed: boolean;
  } | null> {
    const currency = normalizeCurrency(subscription.currency);
    const stored = extractSubscriptionCurrencyPricing(items);

    if (currency === DEFAULT_CURRENCY || !this.subscriptionCurrencyPricing || !stored || stored.source === 'fixed') {
      return null;
    }

    let fresh: SubscriptionCurrencyPricingSnapshot | null = null;

    try {
      fresh = await this.subscriptionCurrencyPricing.buildSnapshot(plan, currency, { eurBase });
    } catch (error) {
      this.logger.warn(`Keeping the ${currency} basis of subscription ${subscription.id}: ${(error as Error).message}`);
    }

    const explicitChanged =
      !!fresh &&
      (fresh.source === 'explicit' || stored.source === 'explicit') &&
      (fresh.source !== stored.source || Math.abs(Number(fresh.amount) - Number(stored.amount)) >= 0.00005);
    const next = explicitChanged && fresh ? fresh : stored;

    return { pricing: this.subscriptionCurrencyPricing, stored, next, changed: next !== stored };
  }

  /** Whether a fresh currency pricing basis differs enough from the frozen one to change the price. */
  private currencySnapshotChanged(
    stored: SubscriptionCurrencyPricingSnapshot,
    fresh: SubscriptionCurrencyPricingSnapshot,
  ): boolean {
    if (stored.source !== fresh.source) {
      return true;
    }

    if (fresh.source === 'explicit') {
      return Math.abs(Number(stored.amount) - Number(fresh.amount)) >= 0.00005;
    }

    if (!stored.rate || !fresh.rate) {
      return false;
    }

    return Math.abs(fresh.rate - stored.rate) / stored.rate >= FX_CONVERTED_PRICE_RECALC_TOLERANCE;
  }

  /** Stores the pricing snapshot on the items carrying one (else on the first item). */
  private async writeCurrencySnapshot(
    items: Array<{ id: string; configSnapshot?: Record<string, unknown> }>,
    snapshot: SubscriptionCurrencyPricingSnapshot,
  ): Promise<void> {
    const carrying = items.filter((item) =>
      parseSubscriptionCurrencyPricing(item.configSnapshot?.[BILLING_CURRENCY_PRICING_CONFIG_KEY]),
    );

    for (const item of carrying.length > 0 ? carrying : items.slice(0, 1)) {
      await this.subscriptionItemsRepository.updateConfigSnapshot(
        item.id,
        withSubscriptionCurrencyPricing(item.configSnapshot, snapshot),
      );
    }
  }

  /** Plan price per period (net) of a subscription in its currency for an EUR infrastructure base. */
  private async subscriptionPlanNet(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    eurBase: number | undefined,
    items: Array<{ configSnapshot?: Record<string, unknown> }>,
  ): Promise<number> {
    const currency = normalizeCurrency(subscription.currency);

    if (currency === DEFAULT_CURRENCY || !this.subscriptionCurrencyPricing) {
      return this.pricingService.calculate(plan, eurBase).totalPrice;
    }

    return await this.subscriptionCurrencyPricing.planPeriodNet({
      currency,
      plan,
      eurBase,
      snapshot: extractSubscriptionCurrencyPricing(items),
    });
  }

  /**
   * Migrates eligible subscriptions after an admin commercial plan change
   * (base price, margins, and/or VAT category), using previous pricing for the "old" side.
   */
  async processCommercialPlanUpdate(params: {
    planId: string;
    changeId: string;
    runDate: string;
    changedAt: Date;
    previousPricing: PlanCommercialPricingSnapshot;
  }): Promise<ServicePlanPriceRecalcResult> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(params.planId);
    const previousPlan = this.clonePlanWithPricing(plan, params.previousPricing);
    const oldPeriodPriceNet = this.pricingService.calculate(previousPlan).totalPrice;
    const newPeriodPriceNet = this.pricingService.calculate(plan).totalPrice;
    const subscriptions = await this.subscriptionsRepository.findEligibleForPriceRecalcByPlanId(plan.id);
    const migrations: PriceRecalcSubscriptionMigration[] = [];

    for (const subscription of subscriptions) {
      try {
        // Customer cloud subscriptions migrate along their own price set (unchanged when only standard prices moved).
        const migration = await this.processCommercialSubscription({
          subscription,
          previousPlan: planPricingViewFor(previousPlan, subscription.priceVariant),
          plan: planPricingViewFor(plan, subscription.priceVariant),
          runDate: params.runDate,
          changeId: params.changeId,
          changedAt: params.changedAt,
        });

        if (migration) {
          migrations.push(migration);
        }
      } catch (error) {
        this.logger.error(
          `Commercial plan price migration failed for subscription ${subscription.id}: ${(error as Error).message}`,
        );
      }
    }

    return {
      planId: plan.id,
      planName: plan.name,
      planUpdated: true,
      oldPeriodPriceNet,
      newPeriodPriceNet,
      migrations,
    };
  }

  async processPlan(plan: ServicePlanEntity, runDate: string, changedAt: Date): Promise<ServicePlanPriceRecalcResult> {
    const provider = resolveServiceTypeAllowedProviders(plan.serviceType ?? {})[0] ?? undefined;
    const providerDefaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);
    const defaultServerType = this.resolvePlanPricingServerType(plan);
    const currentPlanBase = this.parseNumeric(plan.basePrice);
    const oldPeriodPriceNet = this.pricingService.calculate(plan, currentPlanBase).totalPrice;

    if (!provider || !defaultServerType) {
      this.logger.warn(`Skipping service plan ${plan.id}; provider or pricing server type is missing`);

      return {
        planId: plan.id,
        planName: plan.name,
        planUpdated: false,
        oldPeriodPriceNet,
        newPeriodPriceNet: oldPeriodPriceNet,
        migrations: [],
      };
    }

    let livePlanBase: number | null;

    try {
      livePlanBase = await resolveServerTypePriceMonthly(
        this.providerServerTypesService,
        provider,
        defaultServerType,
        providerDefaults,
      );
    } catch (error) {
      this.logger.warn(`Skipping service plan ${plan.id}; live catalog lookup failed: ${(error as Error).message}`);

      return {
        planId: plan.id,
        planName: plan.name,
        planUpdated: false,
        oldPeriodPriceNet,
        newPeriodPriceNet: oldPeriodPriceNet,
        migrations: [],
      };
    }

    if (livePlanBase == null) {
      this.logger.warn(`Skipping service plan ${plan.id}; live catalog price is unavailable`);

      return {
        planId: plan.id,
        planName: plan.name,
        planUpdated: false,
        oldPeriodPriceNet,
        newPeriodPriceNet: oldPeriodPriceNet,
        migrations: [],
      };
    }

    if (
      currentPlanBase != null &&
      currentPlanBase > 0 &&
      this.providerServerTypesService.isConvertedCatalog?.(provider) &&
      Math.abs(livePlanBase - currentPlanBase) / currentPlanBase < FX_CONVERTED_PRICE_RECALC_TOLERANCE
    ) {
      this.logger.debug(
        `Skipping service plan ${plan.id}; converted provider price moved less than ${FX_CONVERTED_PRICE_RECALC_TOLERANCE * 100}%`,
      );

      return {
        planId: plan.id,
        planName: plan.name,
        planUpdated: false,
        oldPeriodPriceNet,
        newPeriodPriceNet: oldPeriodPriceNet,
        migrations: [],
      };
    }

    const newPeriodPriceNet = this.pricingService.calculate(plan, livePlanBase).totalPrice;
    const planUpdated = !this.sameBasePrice(currentPlanBase, livePlanBase);

    if (planUpdated) {
      await this.servicePlansRepository.update(plan.id, { basePrice: livePlanBase.toFixed(4) });
    }

    const subscriptions = await this.subscriptionsRepository.findEligibleForPriceRecalcByPlanId(plan.id);
    const migrations: PriceRecalcSubscriptionMigration[] = [];

    for (const subscription of subscriptions) {
      // Customer cloud prices never carry the provider's infrastructure price: nothing to recalculate.
      if (ignoresInfrastructureBase(planPricingViewFor(plan, subscription.priceVariant))) {
        continue;
      }

      try {
        const migration = await this.processSubscription({
          subscription,
          plan,
          runDate,
          changedAt,
          provider,
          providerDefaults,
          livePlanBase,
        });

        if (migration) {
          migrations.push(migration);
        }
      } catch (error) {
        this.logger.error(
          `Price recalculation failed for subscription ${subscription.id}: ${(error as Error).message}`,
        );
      }
    }

    return {
      planId: plan.id,
      planName: plan.name,
      planUpdated,
      oldPeriodPriceNet,
      newPeriodPriceNet,
      migrations,
    };
  }

  private async processSubscription(params: {
    subscription: SubscriptionEntity;
    plan: ServicePlanEntity;
    runDate: string;
    changedAt: Date;
    provider: string;
    providerDefaults: Record<string, string>;
    livePlanBase: number;
  }): Promise<PriceRecalcSubscriptionMigration | null> {
    const { subscription, plan, runDate, changedAt, provider, providerDefaults, livePlanBase } = params;
    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscription.id);
    const currentInfraBase = await resolveSubscriptionBillingBaseOverride(items, this.providerServerTypesService);
    const newInfraBase = await this.resolveNewInfraBase(items, provider, providerDefaults, livePlanBase);
    const addonTotalNet = activeAddons.reduce((sum, addon) => sum + this.parseAddonPrice(addon), 0);
    // Amounts in the subscription currency (EUR: unchanged EUR calculation).
    const currency = normalizeCurrency(subscription.currency);
    const currentPeriodNet = roundCurrencyAmount(
      (await this.subscriptionPlanNet(subscription, plan, currentInfraBase, items)) + addonTotalNet,
      currency,
    );
    const newPeriodNet = roundCurrencyAmount(
      (await this.subscriptionPlanNet(subscription, plan, newInfraBase, items)) + addonTotalNet,
      currency,
    );
    const periodDeltaNet = roundCurrencyAmount(newPeriodNet - currentPeriodNet, currency);
    const currentComparableBase = currentInfraBase ?? this.parseNumeric(plan.basePrice);

    if (
      Math.abs(periodDeltaNet) < minBillableAmount(currency) &&
      this.sameBasePrice(currentComparableBase, newInfraBase)
    ) {
      return null;
    }

    const remainingPeriodRatio = this.resolveRemainingPeriodRatio(subscription, changedAt);
    const elapsedPeriodRatio = Math.min(1, Math.max(0, 1 - remainingPeriodRatio));
    const immediateAdjustmentNet = await this.resolveImmediateAdjustmentNet({
      plan,
      subscriptionId: subscription.id,
      currentPeriodNet,
      periodDeltaNet,
      remainingPeriodRatio,
      elapsedPeriodRatio,
      currency,
    });
    const billingOutcome = await this.billingService.applySettlement({
      subscription,
      plan,
      changedAt,
      snapshot: {
        currentPeriodNet,
        periodDeltaNet,
        immediateAdjustmentNet,
      },
      primarySourceRef: priceRecalcPrimarySourceRef(runDate, subscription.id),
      carrySourceRef: priceRecalcCarrySourceRef(runDate, subscription.id),
      adjustmentKinds: PRICE_RECALC_ADJUSTMENT_KINDS,
      creditReason: PRICE_RECALC_CREDIT_REASON,
      ...priceChangeLineTexts('priceRecalc', runDate, subscription.number),
      auditProcess: 'subscription.price_recalc.billing',
      auditIdKey: 'priceRecalcRef',
      auditIdValue: priceRecalcPrimarySourceRef(runDate, subscription.id),
    });

    for (const item of items) {
      await this.subscriptionItemsRepository.updateConfigSnapshot(item.id, {
        ...(item.configSnapshot ?? {}),
        [BILLING_BASE_PRICE_CONFIG_KEY]: newInfraBase,
      });
    }

    await this.subscriptionsRepository.update(subscription.id, {
      statutoryWithdrawalRestartedAt: changedAt,
    });

    const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);
    const previousTotals = this.computePeriodTotals(currentPeriodNet, plan, taxContext, currency);
    const nextTotals = this.computePeriodTotals(newPeriodNet, plan, taxContext, currency);

    return {
      subscription,
      planBilling: {
        billInAdvance: plan.billInAdvance,
        billingIntervalType: plan.billingIntervalType,
      },
      userId: subscription.userId,
      subscriptionNumber: subscription.number,
      productName: plan.name,
      runDate,
      ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
      oldNet: currentPeriodNet,
      oldTax: previousTotals.tax,
      oldTotal: previousTotals.total,
      newNet: newPeriodNet,
      newTax: nextTotals.tax,
      newTotal: nextTotals.total,
      billingOutcome,
    };
  }

  private async processCommercialSubscription(params: {
    subscription: SubscriptionEntity;
    previousPlan: ServicePlanEntity;
    plan: ServicePlanEntity;
    runDate: string;
    changeId: string;
    changedAt: Date;
  }): Promise<PriceRecalcSubscriptionMigration | null> {
    const { subscription, previousPlan, plan, runDate, changeId, changedAt } = params;
    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
    const activeAddons = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscription.id);
    const billingBase = await resolveSubscriptionBillingBaseOverride(items, this.providerServerTypesService);
    const addonTotalNet = activeAddons.reduce((sum, addon) => sum + this.parseAddonPrice(addon), 0);
    // Amounts in the subscription currency: derived prices follow the EUR edit at the frozen rate; explicit prices
    // follow an edit of the explicit price in the currency (the job is also enqueued for those, with the unchanged
    // EUR pricing as `previousPricing`).
    const currency = normalizeCurrency(subscription.currency);
    const minBillable = minBillableAmount(currency);
    const currencyBasis = await this.commercialCurrencyBasis(subscription, plan, billingBase, items);
    const currentPeriodNet = roundCurrencyAmount(
      (currencyBasis
        ? await currencyBasis.pricing.applySnapshot(previousPlan, billingBase, currencyBasis.stored)
        : await this.subscriptionPlanNet(subscription, previousPlan, billingBase, items)) + addonTotalNet,
      currency,
    );
    const newPeriodNet = roundCurrencyAmount(
      (currencyBasis
        ? await currencyBasis.pricing.applySnapshot(plan, billingBase, currencyBasis.next)
        : await this.subscriptionPlanNet(subscription, plan, billingBase, items)) + addonTotalNet,
      currency,
    );
    const periodDeltaNet = roundCurrencyAmount(newPeriodNet - currentPeriodNet, currency);
    const previousTaxCategory = resolvePlanTaxCategory(previousPlan);
    const nextTaxCategory = resolvePlanTaxCategory(plan);
    const taxCategoryChanged = previousTaxCategory !== nextTaxCategory;

    if (Math.abs(periodDeltaNet) < minBillable && !taxCategoryChanged) {
      if (currencyBasis?.changed) {
        await this.writeCurrencySnapshot(items as never, currencyBasis.next);
      }

      return null;
    }

    let billingOutcome: PeriodPriceChangeBillingOutcome = 'none';

    if (Math.abs(periodDeltaNet) >= minBillable) {
      const remainingPeriodRatio = this.resolveRemainingPeriodRatio(subscription, changedAt);
      const elapsedPeriodRatio = Math.min(1, Math.max(0, 1 - remainingPeriodRatio));
      const immediateAdjustmentNet = await this.resolveImmediateAdjustmentNet({
        plan,
        subscriptionId: subscription.id,
        currentPeriodNet,
        periodDeltaNet,
        remainingPeriodRatio,
        elapsedPeriodRatio,
        currency,
      });

      billingOutcome = await this.billingService.applySettlement({
        subscription,
        plan,
        changedAt,
        snapshot: {
          currentPeriodNet,
          periodDeltaNet,
          immediateAdjustmentNet,
        },
        primarySourceRef: planPriceMigratePrimarySourceRef(changeId, subscription.id),
        carrySourceRef: planPriceMigrateCarrySourceRef(changeId, subscription.id),
        adjustmentKinds: PLAN_PRICE_MIGRATE_ADJUSTMENT_KINDS,
        creditReason: PLAN_PRICE_MIGRATE_CREDIT_REASON,
        ...priceChangeLineTexts('planPriceUpdate', runDate, subscription.number),
        auditProcess: 'subscription.plan_price_migrate.billing',
        auditIdKey: 'planPriceMigrateRef',
        auditIdValue: planPriceMigratePrimarySourceRef(changeId, subscription.id),
      });
    }

    if (currencyBasis?.changed) {
      await this.writeCurrencySnapshot(items as never, currencyBasis.next);
    }

    await this.subscriptionsRepository.update(subscription.id, {
      statutoryWithdrawalRestartedAt: changedAt,
    });

    const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);
    const previousTotals = this.computePeriodTotals(currentPeriodNet, previousPlan, taxContext, currency);
    const nextTotals = this.computePeriodTotals(newPeriodNet, plan, taxContext, currency);

    return {
      subscription,
      planBilling: {
        billInAdvance: plan.billInAdvance,
        billingIntervalType: plan.billingIntervalType,
      },
      userId: subscription.userId,
      subscriptionNumber: subscription.number,
      productName: plan.name,
      runDate,
      ...(currency !== DEFAULT_CURRENCY ? { currency } : {}),
      oldNet: currentPeriodNet,
      oldTax: previousTotals.tax,
      oldTotal: previousTotals.total,
      newNet: newPeriodNet,
      newTax: nextTotals.tax,
      newTotal: nextTotals.total,
      billingOutcome,
    };
  }

  private clonePlanWithPricing(plan: ServicePlanEntity, pricing: PlanCommercialPricingSnapshot): ServicePlanEntity {
    return {
      ...plan,
      basePrice: pricing.basePrice ?? undefined,
      marginPercent: pricing.marginPercent ?? undefined,
      marginFixed: pricing.marginFixed ?? undefined,
      taxCategory: pricing.taxCategory as TaxCategory,
      ...(pricing.customerCloudPricingMode !== undefined
        ? {
            customerCloudPricingMode: pricing.customerCloudPricingMode ?? 'standard',
            customerCloudBasePrice: pricing.customerCloudBasePrice ?? null,
            customerCloudMarginPercent: pricing.customerCloudMarginPercent ?? null,
            customerCloudMarginFixed: pricing.customerCloudMarginFixed ?? null,
          }
        : {}),
    } as ServicePlanEntity;
  }

  private resolvePlanPricingServerType(plan: ServicePlanEntity): string | undefined {
    const configuredServerType = plan.providerConfigDefaults?.['serverType'];

    if (typeof configuredServerType === 'string' && configuredServerType.trim()) {
      return configuredServerType.trim();
    }

    return plan.allowedServerTypes.find((value) => typeof value === 'string' && value.trim())?.trim();
  }

  private async resolveNewInfraBase(
    items: Array<{ configSnapshot?: Record<string, unknown> }>,
    provider: string,
    providerDefaults: Record<string, string>,
    livePlanBase: number,
  ): Promise<number> {
    for (const item of items) {
      const serverType = item.configSnapshot?.['serverType'];

      if (typeof serverType !== 'string' || !serverType.trim()) {
        continue;
      }

      try {
        const resolved = await resolveServerTypePriceMonthly(
          this.providerServerTypesService,
          provider,
          serverType.trim(),
          providerDefaults,
        );

        if (resolved != null) {
          return resolved;
        }
      } catch (error) {
        this.logger.warn(`Falling back to plan base for server type ${serverType}: ${(error as Error).message}`);
      }
    }

    return livePlanBase;
  }

  private async resolveImmediateAdjustmentNet(params: {
    plan: ServicePlanEntity;
    subscriptionId: string;
    currentPeriodNet: number;
    periodDeltaNet: number;
    remainingPeriodRatio: number;
    elapsedPeriodRatio: number;
    currency?: string;
  }): Promise<number> {
    const { plan, currentPeriodNet, periodDeltaNet, remainingPeriodRatio, elapsedPeriodRatio, currency } = params;

    if (plan.billInAdvance === true) {
      const hasUnbilledPeriodCharge = await this.openPositionsRepository.hasUnbilledPeriodChargeForSubscription(
        params.subscriptionId,
      );

      if (hasUnbilledPeriodCharge) {
        return roundCurrencyAmount(-periodDeltaNet * elapsedPeriodRatio, currency);
      }

      return roundCurrencyAmount(periodDeltaNet * remainingPeriodRatio, currency);
    }

    return roundCurrencyAmount(currentPeriodNet * elapsedPeriodRatio, currency);
  }

  private resolveRemainingPeriodRatio(subscription: SubscriptionEntity, now: Date): number {
    const start = subscription.currentPeriodStart;
    const end = subscription.currentPeriodEnd;

    if (!start || !end || end.getTime() <= start.getTime()) {
      return 0;
    }

    const ratio = (end.getTime() - now.getTime()) / (end.getTime() - start.getTime());

    return Math.min(1, Math.max(0, ratio));
  }

  private computePeriodTotals(
    net: number,
    plan: ServicePlanEntity,
    taxContext: Awaited<ReturnType<InvoiceTaxContextService['resolveForUser']>>,
    currency?: string,
  ): { tax: number; total: number } {
    const totalGross = this.taxCalculationService.computeLines(
      [
        {
          description: 'Subscription period',
          quantity: 1,
          unitPriceNet: net,
          taxCategory: resolvePlanTaxCategory(plan),
        },
      ],
      {
        taxTreatment: taxContext.treatment,
        forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
      },
    ).totalGross;

    return {
      tax: roundCurrencyAmount(totalGross - net, currency),
      total: roundCurrencyAmount(totalGross, currency),
    };
  }

  private parseAddonPrice(addon: SubscriptionAddonEntity): number {
    const parsed = Number(addon.unitPriceSnapshot ?? 0);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  private parseNumeric(value?: string | null): number | undefined {
    if (!value?.trim()) {
      return undefined;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private sameBasePrice(left: number | undefined, right: number | undefined): boolean {
    if (left == null && right == null) {
      return true;
    }

    if (left == null || right == null) {
      return false;
    }

    return Math.abs(left - right) < 0.00005;
  }

  getWithdrawalPeriodDays(): number {
    return getStatutoryWithdrawalPeriodDays();
  }
}

/**
 * Open position and credit note texts of a price change (`lines.priceRecalc` / `lines.planPriceUpdate` and their
 * `…Credit` variants), each made in the language of the document it ends up on.
 */
function priceChangeLineTexts(
  key: 'priceRecalc' | 'planPriceUpdate',
  runDate: string,
  subscriptionNumber: string,
): Pick<PeriodPriceChangeSettlementParams, 'description' | 'creditLineDescription'> {
  const params = (language: OutputLanguage) => ({
    date: outputFormatter(language).date(runDate),
    number: subscriptionNumber,
  });

  return {
    description: (language) => lineText(language, key, params(language)),
    creditLineDescription: (language) => lineText(language, `${key}Credit`, params(language)),
  };
}
