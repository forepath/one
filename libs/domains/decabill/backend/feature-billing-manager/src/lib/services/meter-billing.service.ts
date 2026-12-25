import type { OutputLanguage } from '@forepath/shared/backend';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Optional } from '@nestjs/common';

import { isCustomerCloudVariant } from '../cloud-accounts/constants/customer-cloud.constants';
import { CatalogPriceTargetType, CUSTOMER_CLOUD_CATALOG_TARGET } from '../constants/catalog-price.constants';
import type { MeterHistorySeriesDto, SubscriptionMeterHistoryDto } from '../dto/meter-history.dto';
import type { SubscriptionMeterSummaryDto } from '../dto/meter-response.dto';
import type { MeterAggregator } from '../entities/meter.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import type { UsageAttachmentType } from '../entities/usage-record.entity';
import { AddonMetersRepository } from '../repositories/addon-meters.repository';
import { ServicePlanMetersRepository } from '../repositories/service-plan-meters.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypeMetersRepository } from '../repositories/service-type-meters.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { UsageRecordsRepository } from '../repositories/usage-records.repository';
import { minBillableAmount, roundCurrencyAmount } from '../utils/currency-amount.util';
import { DEFAULT_LINE_LANGUAGE, lineText } from '../utils/line-text.util';
import {
  aggregateMeterValues,
  computeBillableMeterValue,
  filterEntriesForAttachment,
  resolveEffectiveIncludedUsage,
  resolveEffectiveUnitPriceNet,
  type MeterUsageEntry,
  usageInWindow,
  usageOfChargedPeriod,
} from '../utils/meter-aggregation.util';
import { formatMeterHistoryPeriodBucket, fillMeterHistoryPeriodSeries } from '../utils/meter-history-date.util';

import { CurrencyPriceUnavailableException, CurrencyPricingService } from './currency-pricing.service';

export type MeterChargeLine = {
  description: string;
  quantity: number;
  unitPriceNet: number;
  meterId: string;
  attachmentType: 'plan' | 'addon';
  addonId?: string | null;
  aggregatedValue: number;
  billableValue: number;
  effectiveIncludedUsage: number;
  effectiveUnitPriceNet: number;
};

type EffectivePlanMeterLink = {
  /** Id of the override row (service plan or service type meter link). */
  id?: string;
  /** Where the link comes from (decides the explicit-price target of an override unit price). */
  source?: 'plan' | 'type';
  meterId: string;
  unitPriceNet?: string | null;
  includedUsage?: string | null;
  customerCloudUnitPriceNet?: string | null;
  customerCloudIncludedUsage?: string | null;
  /** Attachment source of the link row (`manual` | `module` | `provider`). */
  attachmentSource?: string;
  meter?: {
    id: string;
    key: string;
    name: string;
    unitLabel?: string | null;
    aggregator: import('../entities/meter.entity').MeterAggregator;
    defaultUnitPriceNet: string;
    defaultIncludedUsage?: string;
    isActive: boolean;
  };
};

/** Estimated usage charge: EUR as before (2 decimals), other currencies in their minor units. */
function estimateMeterCharge(billableValue: number, unitPriceNet: number, currency: string): number {
  return currency === DEFAULT_CURRENCY
    ? Math.round(billableValue * unitPriceNet * 100) / 100
    : roundCurrencyAmount(billableValue * unitPriceNet, currency);
}

@Injectable()
export class MeterBillingService {
  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly servicePlanMetersRepository: ServicePlanMetersRepository,
    private readonly serviceTypeMetersRepository: ServiceTypeMetersRepository,
    private readonly addonMetersRepository: AddonMetersRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly usageRecordsRepository: UsageRecordsRepository,
    @Optional() private readonly currencyPricing?: CurrencyPricingService,
  ) {}

  /**
   * Unit price (net) of a meter in `currency`: the override of the link or the meter default; for currencies other
   * than EUR the explicit price of that row in the currency, else the EUR price at today's rate (unit prices keep
   * two more decimals than the currency). EUR: the EUR price unchanged.
   *
   * @throws CurrencyPriceUnavailableException (400) when no rate exists (charging never falls back to EUR).
   */
  private async resolveUnitPriceIn(
    currency: string,
    link: { id?: string; unitPriceNet?: string | null },
    overrideTarget: CatalogPriceTargetType,
    meter: { id: string; defaultUnitPriceNet: string },
  ): Promise<number> {
    const eurUnitPrice = resolveEffectiveUnitPriceNet(link.unitPriceNet, meter.defaultUnitPriceNet);

    if (currency === DEFAULT_CURRENCY) {
      return eurUnitPrice;
    }

    if (!this.currencyPricing) {
      throw new Error(`Meter prices in ${currency} are not available`);
    }

    const hasOverride = link.unitPriceNet != null && String(link.unitPriceNet).trim() !== '';
    const price = await this.currencyPricing.price(
      hasOverride ? overrideTarget : CatalogPriceTargetType.METER,
      hasOverride ? (link.id ?? null) : meter.id,
      eurUnitPrice,
      currency,
    );

    return price.amount;
  }

  /**
   * Unit price of a link for the subscription's price set. Customer cloud subscriptions use the link's customer cloud
   * unit price (explicit prices from the customer cloud target); without one, provider-sourced meters are not charged
   * (the customer pays the provider) and every other meter uses the standard price.
   */
  private async variantUnitPriceIn(
    currency: string,
    link: {
      id?: string;
      unitPriceNet?: string | null;
      customerCloudUnitPriceNet?: string | null;
      source?: string;
      attachmentSource?: string;
    },
    overrideTarget: CatalogPriceTargetType,
    meter: { id: string; defaultUnitPriceNet: string },
    customerCloud: boolean,
  ): Promise<number> {
    if (customerCloud) {
      if (link.customerCloudUnitPriceNet != null && String(link.customerCloudUnitPriceNet).trim() !== '') {
        return await this.resolveUnitPriceIn(
          currency,
          { id: link.id, unitPriceNet: link.customerCloudUnitPriceNet },
          CUSTOMER_CLOUD_CATALOG_TARGET[overrideTarget] ?? overrideTarget,
          meter,
        );
      }

      if ((link.attachmentSource ?? link.source) === 'provider') {
        return 0;
      }
    }

    return await this.resolveUnitPriceIn(currency, link, overrideTarget, meter);
  }

  /** Included usage of a link for the subscription's price set (customer cloud override, else standard). */
  private variantIncludedUsage(
    link: { includedUsage?: string | null; customerCloudIncludedUsage?: string | null },
    meter: { defaultIncludedUsage?: string },
    customerCloud: boolean,
  ): number {
    if (
      customerCloud &&
      link.customerCloudIncludedUsage != null &&
      String(link.customerCloudIncludedUsage).trim() !== ''
    ) {
      return Number(link.customerCloudIncludedUsage);
    }

    return resolveEffectiveIncludedUsage(link.includedUsage, meter.defaultIncludedUsage ?? 0);
  }

  /** Display only: like `variantUnitPriceIn`, but `null` instead of throwing when no rate exists. */
  private async displayVariantUnitPriceIn(
    ...args: Parameters<MeterBillingService['variantUnitPriceIn']>
  ): Promise<number | null> {
    try {
      return await this.variantUnitPriceIn(...args);
    } catch (error) {
      if (error instanceof CurrencyPriceUnavailableException) {
        return null;
      }

      throw error;
    }
  }

  private async resolveServiceTypeIdForPlan(planId: string, known?: string | null): Promise<string | null> {
    if (known !== undefined) {
      return known ?? null;
    }

    const plan = await this.servicePlansRepository.findById(planId);

    return plan?.serviceTypeId ?? null;
  }

  private async resolveEffectivePlanMeterLinks(
    planId: string,
    serviceTypeId?: string | null,
  ): Promise<EffectivePlanMeterLink[]> {
    const resolvedTypeId = await this.resolveServiceTypeIdForPlan(planId, serviceTypeId);
    const planLinks = await this.servicePlanMetersRepository.findByPlanId(planId);
    const byMeterId = new Map<string, EffectivePlanMeterLink>();

    for (const link of planLinks) {
      byMeterId.set(link.meterId, { ...link, attachmentSource: link.source, source: 'plan' });
    }

    if (resolvedTypeId) {
      const typeLinks = await this.serviceTypeMetersRepository.findByServiceTypeId(resolvedTypeId);

      for (const link of typeLinks) {
        if (!byMeterId.has(link.meterId)) {
          byMeterId.set(link.meterId, { ...link, attachmentSource: link.source, source: 'type' });
        }
      }
    }

    return Array.from(byMeterId.values());
  }

  async hasAnyMeterAttachments(subscription: SubscriptionEntity, serviceTypeId?: string | null): Promise<boolean> {
    const planMeters = await this.resolveEffectivePlanMeterLinks(subscription.planId, serviceTypeId);

    if (planMeters.length > 0) {
      return true;
    }

    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(subscription.id);

    if (billableAddons.length === 0) {
      return false;
    }

    const addonMeters = await this.addonMetersRepository.findByAddonIds(billableAddons.map((row) => row.addonId));

    return addonMeters.length > 0;
  }

  async buildMeterChargeLines(params: {
    subscription: SubscriptionEntity;
    plan: ServicePlanEntity;
    periodStart: Date;
    periodEnd: Date;
    /** Billing periods of the charge: each has its own included usage (default: one period from start to end). */
    periods?: { start: Date; end: Date; periodStart?: Date }[];
    /** Language of the invoice the lines go on (default: English). */
    language?: OutputLanguage;
  }): Promise<MeterChargeLine[]> {
    const language = params.language ?? DEFAULT_LINE_LANGUAGE;

    if (params.plan.billInAdvance === true) {
      return [];
    }

    const usageRows = await this.usageRecordsRepository.findMeteredForSubscription(params.subscription.id);
    const entries: MeterUsageEntry[] = usageRows.map((row) => ({
      id: row.id,
      meterId: row.meterId,
      value: row.value,
      attachmentType: row.attachmentType,
      addonId: row.addonId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      createdAt: row.createdAt,
    }));
    const lines: MeterChargeLine[] = [];
    const periods = params.periods?.length ? params.periods : [{ start: params.periodStart, end: params.periodEnd }];
    // Usage is billed in the subscription currency (EUR for subscriptions without one).
    const currency = normalizeCurrency(params.subscription.currency);
    const minBillable = minBillableAmount(currency);
    const customerCloud = isCustomerCloudVariant(params.subscription.priceVariant);
    const planMeters = await this.resolveEffectivePlanMeterLinks(params.subscription.planId, params.plan.serviceTypeId);

    for (const link of planMeters) {
      const meter = link.meter;

      if (!meter || !meter.isActive) {
        continue;
      }

      const effectiveUnitPriceNet = await this.variantUnitPriceIn(
        currency,
        link,
        link.source === 'type' ? CatalogPriceTargetType.SERVICE_TYPE_METER : CatalogPriceTargetType.SERVICE_PLAN_METER,
        meter,
        customerCloud,
      );
      const effectiveIncludedUsage = this.variantIncludedUsage(link, meter, customerCloud);
      const { aggregatedValue, billableValue } = sumMeterPeriods(
        entries,
        { meterId: meter.id, attachmentType: 'plan' },
        periods,
        meter.aggregator,
        effectiveIncludedUsage,
      );
      const unitPriceNet = roundCurrencyAmount(billableValue * effectiveUnitPriceNet, currency);

      if (unitPriceNet < minBillable) {
        continue;
      }

      lines.push({
        description: lineText(language, 'usage', { meter: meterLineLabel(meter) }),
        quantity: 1,
        unitPriceNet,
        meterId: meter.id,
        attachmentType: 'plan',
        addonId: null,
        aggregatedValue,
        billableValue,
        effectiveIncludedUsage,
        effectiveUnitPriceNet,
      });
    }

    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(params.subscription.id);
    const addonMeterLinks = await this.addonMetersRepository.findByAddonIds(billableAddons.map((row) => row.addonId));
    const linksByAddon = new Map<string, typeof addonMeterLinks>();

    for (const link of addonMeterLinks) {
      const list = linksByAddon.get(link.addonId) ?? [];

      list.push(link);
      linksByAddon.set(link.addonId, list);
    }

    for (const subscriptionAddon of billableAddons) {
      const links = linksByAddon.get(subscriptionAddon.addonId) ?? [];

      for (const link of links) {
        const meter = link.meter;

        if (!meter || !meter.isActive) {
          continue;
        }

        const effectiveUnitPriceNet = await this.variantUnitPriceIn(
          currency,
          link,
          CatalogPriceTargetType.ADDON_METER,
          meter,
          customerCloud,
        );
        const effectiveIncludedUsage = this.variantIncludedUsage(link, meter, customerCloud);
        const { aggregatedValue, billableValue } = sumMeterPeriods(
          entries,
          { meterId: meter.id, attachmentType: 'addon', addonId: subscriptionAddon.addonId },
          periods,
          meter.aggregator,
          effectiveIncludedUsage,
        );
        const unitPriceNet = roundCurrencyAmount(billableValue * effectiveUnitPriceNet, currency);

        if (unitPriceNet < minBillable) {
          continue;
        }

        const addonLabel = subscriptionAddon.addonNameSnapshot || lineText(language, 'addonFallback');

        lines.push({
          description: lineText(language, 'usageAddon', { meter: meterLineLabel(meter), addon: addonLabel }),
          quantity: 1,
          unitPriceNet,
          meterId: meter.id,
          attachmentType: 'addon',
          addonId: subscriptionAddon.addonId,
          aggregatedValue,
          billableValue,
          effectiveIncludedUsage,
          effectiveUnitPriceNet,
        });
      }
    }

    return lines;
  }

  async buildSubscriptionMeterSummaries(params: {
    subscription: SubscriptionEntity;
    periodStart?: Date | null;
    periodEnd?: Date | null;
  }): Promise<SubscriptionMeterSummaryDto[]> {
    const periodStart = params.periodStart ?? params.subscription.currentPeriodStart ?? params.subscription.createdAt;
    const periodEnd = params.periodEnd ?? params.subscription.currentPeriodEnd ?? new Date();
    // Display: unit prices and estimates in the subscription currency (EUR unchanged).
    const currency = normalizeCurrency(params.subscription.currency);
    const usageRows = await this.usageRecordsRepository.findMeteredForSubscription(params.subscription.id);
    const entries: MeterUsageEntry[] = usageRows.map((row) => ({
      id: row.id,
      meterId: row.meterId,
      value: row.value,
      attachmentType: row.attachmentType,
      addonId: row.addonId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      createdAt: row.createdAt,
    }));
    const summaries: SubscriptionMeterSummaryDto[] = [];
    const customerCloud = isCustomerCloudVariant(params.subscription.priceVariant);
    const planMeters = await this.resolveEffectivePlanMeterLinks(params.subscription.planId);

    for (const link of planMeters) {
      const meter = link.meter;

      if (!meter) {
        continue;
      }

      const window: Parameters<typeof filterEntriesForAttachment>[1] = {
        meterId: meter.id,
        attachmentType: 'plan',
        periodStart,
        periodEnd,
      };
      const matching = filterEntriesForAttachment(entries, window);
      const aggregatedValue = usageInWindow(entries, window, meter.aggregator);
      const unitPrice = await this.displayVariantUnitPriceIn(
        currency,
        link,
        link.source === 'type' ? CatalogPriceTargetType.SERVICE_TYPE_METER : CatalogPriceTargetType.SERVICE_PLAN_METER,
        meter,
        customerCloud,
      );
      const effectiveUnitPriceNet = unitPrice ?? 0;
      const effectiveIncludedUsage = this.variantIncludedUsage(link, meter, customerCloud);
      const billableValue = computeBillableMeterValue(aggregatedValue, effectiveIncludedUsage);

      summaries.push({
        currency,
        ...(unitPrice === null ? { priceUnavailable: true } : {}),
        meterId: meter.id,
        key: meter.key,
        name: meter.name,
        unitLabel: meter.unitLabel ?? null,
        aggregator: meter.aggregator,
        attachmentType: 'plan',
        addonId: null,
        addonName: null,
        effectiveUnitPriceNet,
        effectiveIncludedUsage,
        aggregatedValue,
        billableValue,
        estimatedChargeNet: estimateMeterCharge(billableValue, effectiveUnitPriceNet, currency),
        entryCount: matching.length,
        periodStart,
        periodEnd,
      });
    }

    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(params.subscription.id);
    const addonMeterLinks = await this.addonMetersRepository.findByAddonIds(billableAddons.map((row) => row.addonId));
    const linksByAddon = new Map<string, typeof addonMeterLinks>();

    for (const link of addonMeterLinks) {
      const list = linksByAddon.get(link.addonId) ?? [];

      list.push(link);
      linksByAddon.set(link.addonId, list);
    }

    for (const subscriptionAddon of billableAddons) {
      const links = linksByAddon.get(subscriptionAddon.addonId) ?? [];

      for (const link of links) {
        const meter = link.meter;

        if (!meter) {
          continue;
        }

        const window: Parameters<typeof filterEntriesForAttachment>[1] = {
          meterId: meter.id,
          attachmentType: 'addon',
          addonId: subscriptionAddon.addonId,
          periodStart,
          periodEnd,
        };
        const matching = filterEntriesForAttachment(entries, window);
        const aggregatedValue = usageInWindow(entries, window, meter.aggregator);
        const unitPrice = await this.displayVariantUnitPriceIn(
          currency,
          link,
          CatalogPriceTargetType.ADDON_METER,
          meter,
          customerCloud,
        );
        const effectiveUnitPriceNet = unitPrice ?? 0;
        const effectiveIncludedUsage = this.variantIncludedUsage(link, meter, customerCloud);
        const billableValue = computeBillableMeterValue(aggregatedValue, effectiveIncludedUsage);

        summaries.push({
          currency,
          ...(unitPrice === null ? { priceUnavailable: true } : {}),
          meterId: meter.id,
          key: meter.key,
          name: meter.name,
          unitLabel: meter.unitLabel ?? null,
          aggregator: meter.aggregator,
          attachmentType: 'addon',
          addonId: subscriptionAddon.addonId,
          addonName: subscriptionAddon.addonNameSnapshot,
          effectiveUnitPriceNet,
          effectiveIncludedUsage,
          aggregatedValue,
          billableValue,
          estimatedChargeNet: estimateMeterCharge(billableValue, effectiveUnitPriceNet, currency),
          entryCount: matching.length,
          periodStart,
          periodEnd,
        });
      }
    }

    return summaries;
  }

  async buildSubscriptionMeterHistory(params: {
    subscription: SubscriptionEntity;
    from: Date;
    to: Date;
    groupBy: 'day' | 'month';
  }): Promise<SubscriptionMeterHistoryDto> {
    const usageRows = await this.usageRecordsRepository.findMeteredForSubscriptionInRange(
      params.subscription.id,
      params.from,
      params.to,
    );
    const entries: MeterUsageEntry[] = usageRows.map((row) => ({
      id: row.id,
      meterId: row.meterId,
      value: row.value,
      attachmentType: row.attachmentType,
      addonId: row.addonId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      createdAt: row.createdAt,
    }));
    const meters: MeterHistorySeriesDto[] = [];
    const planMeters = await this.resolveEffectivePlanMeterLinks(params.subscription.planId);

    for (const link of planMeters) {
      const meter = link.meter;

      if (!meter) {
        continue;
      }

      meters.push(
        this.buildMeterHistorySeries({
          meter: {
            id: meter.id,
            key: meter.key,
            name: meter.name,
            unitLabel: meter.unitLabel ?? null,
            aggregator: meter.aggregator,
          },
          attachmentType: 'plan',
          addonId: null,
          addonName: null,
          entries,
          groupBy: params.groupBy,
          from: params.from,
          to: params.to,
        }),
      );
    }

    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(params.subscription.id);
    const addonMeterLinks = await this.addonMetersRepository.findByAddonIds(billableAddons.map((row) => row.addonId));
    const linksByAddon = new Map<string, typeof addonMeterLinks>();

    for (const link of addonMeterLinks) {
      const list = linksByAddon.get(link.addonId) ?? [];

      list.push(link);
      linksByAddon.set(link.addonId, list);
    }

    for (const subscriptionAddon of billableAddons) {
      const links = linksByAddon.get(subscriptionAddon.addonId) ?? [];

      for (const link of links) {
        const meter = link.meter;

        if (!meter) {
          continue;
        }

        meters.push(
          this.buildMeterHistorySeries({
            meter: {
              id: meter.id,
              key: meter.key,
              name: meter.name,
              unitLabel: meter.unitLabel ?? null,
              aggregator: meter.aggregator,
            },
            attachmentType: 'addon',
            addonId: subscriptionAddon.addonId,
            addonName: subscriptionAddon.addonNameSnapshot,
            entries,
            groupBy: params.groupBy,
            from: params.from,
            to: params.to,
          }),
        );
      }
    }

    return {
      subscriptionId: params.subscription.id,
      from: params.from.toISOString().slice(0, 10),
      to: params.to.toISOString().slice(0, 10),
      groupBy: params.groupBy,
      meters,
    };
  }

  private buildMeterHistorySeries(params: {
    meter: {
      id: string;
      key: string;
      name: string;
      unitLabel: string | null;
      aggregator: MeterAggregator;
    };
    attachmentType: UsageAttachmentType;
    addonId: string | null;
    addonName: string | null;
    entries: MeterUsageEntry[];
    groupBy: 'day' | 'month';
    from: Date;
    to: Date;
  }): MeterHistorySeriesDto {
    const matching = this.filterEntriesForMeterAttachment(params.entries, {
      meterId: params.meter.id,
      attachmentType: params.attachmentType,
      addonId: params.addonId,
    });
    const buckets = new Map<string, MeterUsageEntry[]>();

    for (const entry of matching) {
      const period = formatMeterHistoryPeriodBucket(entry.periodEnd, params.groupBy);
      const bucket = buckets.get(period) ?? [];

      bucket.push(entry);
      buckets.set(period, bucket);
    }

    const sparseSeries = Array.from(buckets.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([period, bucketEntries]) => ({
        period,
        value: aggregateMeterValues(bucketEntries, params.meter.aggregator),
      }));
    const from = params.from.toISOString().slice(0, 10);
    const to = params.to.toISOString().slice(0, 10);
    const series = fillMeterHistoryPeriodSeries(sparseSeries, from, to, params.groupBy, (period) => ({
      period,
      value: 0,
    }));

    return {
      meterId: params.meter.id,
      key: params.meter.key,
      name: params.meter.name,
      unitLabel: params.meter.unitLabel,
      aggregator: params.meter.aggregator,
      attachmentType: params.attachmentType,
      addonId: params.addonId,
      addonName: params.addonName,
      series,
      totalValue: aggregateMeterValues(matching, params.meter.aggregator),
    };
  }

  private filterEntriesForMeterAttachment(
    entries: MeterUsageEntry[],
    options: {
      meterId: string;
      attachmentType: UsageAttachmentType;
      addonId?: string | null;
    },
  ): MeterUsageEntry[] {
    return entries.filter((entry) => {
      if (entry.meterId !== options.meterId) {
        return false;
      }

      if ((entry.attachmentType ?? 'plan') !== options.attachmentType) {
        return false;
      }

      if (options.attachmentType === 'addon') {
        if (!options.addonId || entry.addonId !== options.addonId) {
          return false;
        }
      }

      return true;
    });
  }
}

/** Meter name with its unit as entered by the administrators (`Traffic (GB)`). */
function meterLineLabel(meter: { name: string; unitLabel?: string | null }): string {
  return meter.unitLabel ? `${meter.name} (${meter.unitLabel})` : meter.name;
}

/** Usage of several billing periods: aggregated and reduced by the included usage period by period. */
function sumMeterPeriods(
  entries: MeterUsageEntry[],
  attachment: { meterId: string; attachmentType: 'plan' | 'addon'; addonId?: string | null },
  periods: { start: Date; end: Date; periodStart?: Date }[],
  aggregator: MeterAggregator,
  includedUsage: number,
): { aggregatedValue: number; billableValue: number } {
  let aggregatedValue = 0;
  let billableValue = 0;

  for (const period of periods) {
    const usage = usageOfChargedPeriod(entries, attachment, period, aggregator, includedUsage);

    aggregatedValue += usage.aggregatedValue;
    billableValue += usage.billableValue;
  }

  return { aggregatedValue, billableValue };
}
