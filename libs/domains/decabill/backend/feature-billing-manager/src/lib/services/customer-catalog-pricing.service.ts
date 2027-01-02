import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { getUserFromRequest, type RequestWithUser } from '@forepath/decabill/backend/util-billing-access';
import { DEFAULT_CURRENCY, currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  addonCatalogTarget,
  ignoresInfrastructureBase,
  planCatalogTarget,
} from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CatalogPriceTargetType } from '../constants/catalog-price.constants';
import type { CustomerPricedAttachedMeterDto } from '../dto/customer-pricing.dto';
import type { AttachedMeterResponseDto } from '../dto/meter-response.dto';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import { canViewInternalPricing } from '../utils/internal-pricing-visibility.util';

import { CurrencyPricingService } from './currency-pricing.service';
import { PricingService } from './pricing.service';

/** Meter attachment priced in a customer currency (see `CustomerPricedAttachedMeterDto`). */
export type CustomerPricedAttachedMeter = CustomerPricedAttachedMeterDto;

/** Owner of meter attachments (decides which override row type holds per-currency prices). */
export type MeterOwner =
  | { kind: 'plan'; planId: string; serviceTypeId?: string | null }
  | { kind: 'addon'; addonId: string };

type MeterLinkType =
  | CatalogPriceTargetType.SERVICE_PLAN_METER
  | CatalogPriceTargetType.SERVICE_TYPE_METER
  | CatalogPriceTargetType.ADDON_METER;

const METER_LINK_SQL: Record<MeterLinkType, string> = {
  [CatalogPriceTargetType.SERVICE_PLAN_METER]: `SELECT id, meter_id FROM billing_service_plan_meters
     WHERE service_plan_id = $1 AND meter_id = ANY($2::uuid[])`,
  [CatalogPriceTargetType.SERVICE_TYPE_METER]: `SELECT id, meter_id FROM billing_service_type_meters
     WHERE service_type_id = $1 AND meter_id = ANY($2::uuid[])`,
  [CatalogPriceTargetType.ADDON_METER]: `SELECT id, meter_id FROM billing_addon_meters
     WHERE addon_id = $1 AND meter_id = ANY($2::uuid[])`,
};

/**
 * Customer-facing catalog prices (portal ordering, plan lists, previews, public offerings) in a customer currency:
 * explicit per-currency prices win, otherwise the EUR price at the ECB rate (`CurrencyPricingService`, lists use
 * `allowMissing`: `null` = not available in that currency). EUR returns the EUR amounts unchanged without any
 * database or rate access, so EUR customers see exactly the prices they saw before.
 */
@Injectable()
export class CustomerCatalogPricingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly currencyPricing: CurrencyPricingService,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
    private readonly pricingService: PricingService,
  ) {}

  /**
   * Currency of customer-facing prices for a request: administrators, managers and the static API key see the
   * canonical catalog currency (EUR); customers their effective billing currency; anonymous callers the tenant default.
   */
  async currencyForRequest(req: RequestWithUser | undefined): Promise<string> {
    if (canViewInternalPricing(req)) {
      return DEFAULT_CURRENCY;
    }

    return await this.currencyForUser(req ? getUserFromRequest(req).userId : undefined);
  }

  /** Effective billing currency of a customer (tenant default without a user). */
  async currencyForUser(userId: string | null | undefined): Promise<string> {
    return userId ? await this.customerCurrency.resolve(userId) : this.customerCurrency.tenantDefaultCurrency();
  }

  /** Tenant default customer currency (`BILLING_DEFAULT_CURRENCY`, EUR when unset). */
  tenantDefaultCurrency(): string {
    return this.customerCurrency.tenantDefaultCurrency();
  }

  /**
   * Net customer price per billing period of each plan in `currency` (`null`: not available in it). With a
   * `basePriceOverride` (live server type price), the plan's explicit price does not apply: the EUR total is derived.
   */
  async planPrices(
    plans: Array<{ plan: ServicePlanEntity; basePriceOverride?: number }>,
    currency: string,
  ): Promise<Array<number | null>> {
    const items = plans.map(({ plan, basePriceOverride }) => {
      // Customer cloud views ignore the infrastructure base: their own explicit price applies.
      const override = ignoresInfrastructureBase(plan) ? undefined : basePriceOverride;

      return {
        target: planCatalogTarget(plan),
        targetId: override === undefined ? plan.id : null,
        eurAmount: (override === undefined
          ? this.pricingService.calculate(plan)
          : this.pricingService.calculate(plan, override)
        ).totalPrice,
      };
    });

    if (normalizeCurrency(currency) === DEFAULT_CURRENCY) {
      return items.map((item) => item.eurAmount);
    }

    const out: Array<number | null> = new Array(items.length).fill(null);

    for (const target of new Set(items.map((item) => item.target))) {
      const indexes = items.map((item, index) => (item.target === target ? index : -1)).filter((index) => index >= 0);
      const prices = await this.currencyPricing.priceMany(
        target,
        indexes.map((index) => ({ targetId: items[index].targetId, eurAmount: items[index].eurAmount })),
        currency,
        { allowMissing: true },
      );

      indexes.forEach((itemIndex, position) => {
        const price = prices[position];

        out[itemIndex] = price ? price.amount : null;
      });
    }

    return out;
  }

  /** Net customer price of one plan per billing period in `currency` (`null`: not available). */
  async planPrice(plan: ServicePlanEntity, currency: string, basePriceOverride?: number): Promise<number | null> {
    return (await this.planPrices([{ plan, basePriceOverride }], currency))[0] ?? null;
  }

  /**
   * Addon base prices in `currency`, keyed by addon id. Addons without a base price keep `null` base price and are
   * available (price 0); `undefined` marks an addon whose price is not available in `currency`.
   */
  async addonBasePrices(
    addons: Array<Pick<AddonEntity, 'id' | 'basePrice' | 'pricingVariant'>>,
    currency: string,
  ): Promise<Map<string, string | null | undefined>> {
    const out = new Map<string, string | null | undefined>();
    const priced = addons.filter((addon) => addon.basePrice !== null && addon.basePrice !== undefined);

    for (const addon of addons) {
      out.set(addon.id, addon.basePrice ?? null);
    }

    if (normalizeCurrency(currency) === DEFAULT_CURRENCY || priced.length === 0) {
      return out;
    }

    // Customer cloud views price from their own catalog target.
    for (const target of new Set(priced.map((addon) => addonCatalogTarget(addon)))) {
      const group = priced.filter((addon) => addonCatalogTarget(addon) === target);
      const prices = await this.currencyPricing.priceMany(
        target,
        group.map((addon) => ({ targetId: addon.id, eurAmount: Number(addon.basePrice) })),
        currency,
        { allowMissing: true },
      );

      group.forEach((addon, index) => {
        const price = prices[index];

        out.set(addon.id, price ? String(price.amount) : undefined);
      });
    }

    return out;
  }

  /**
   * Addon price for the plan's billing period in `currency` (`null`: not available). EUR equals
   * `convertAddonPriceToPlanPeriod(addon, plan)`.
   */
  addonPeriodPrice(
    addon: Pick<AddonEntity, 'basePrice' | 'priceIntervalType' | 'priceIntervalValue'>,
    plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>,
    basePriceInCurrency: string | null | undefined,
    currency: string = DEFAULT_CURRENCY,
  ): number | null {
    if (basePriceInCurrency === undefined) {
      return null;
    }

    const code = normalizeCurrency(currency);

    // Same rounding as the subscription billing (minor units of the currency; EUR unchanged).
    return code === DEFAULT_CURRENCY
      ? convertAddonPriceToPlanPeriod({ ...addon, basePrice: basePriceInCurrency }, plan)
      : convertAddonPriceToPlanPeriod({ ...addon, basePrice: basePriceInCurrency }, plan, currencyMinorUnits(code));
  }

  /**
   * Meter attachments with unit prices in `currency`: the default unit price via the meter's prices, an override via
   * the prices of the override row (plan, inherited service type or addon link). EUR keeps the amounts unchanged.
   */
  async priceAttachedMeters(
    meters: AttachedMeterResponseDto[],
    owner: MeterOwner,
    currency: string,
  ): Promise<CustomerPricedAttachedMeter[]> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY || meters.length === 0) {
      return meters.map((meter) => ({ ...meter, currency: code }));
    }

    const defaults = await this.currencyPricing.priceMany(
      CatalogPriceTargetType.METER,
      meters.map((meter) => ({ targetId: meter.meterId, eurAmount: Number(meter.defaultUnitPriceNet) })),
      code,
      { allowMissing: true },
    );
    const overrides = new Map<string, number | null>();
    const groups = new Map<MeterLinkType, AttachedMeterResponseDto[]>();

    for (const meter of meters) {
      if (meter.unitPriceNetOverride === null || meter.unitPriceNetOverride === undefined) {
        continue;
      }

      const type = this.linkTypeFor(meter, owner);

      groups.set(type, [...(groups.get(type) ?? []), meter]);
    }

    for (const [type, group] of groups) {
      const ownerId = this.ownerIdFor(type, owner);
      const missingIds = group.filter((meter) => !meter.attachmentId);
      const linkIds =
        ownerId && missingIds.length > 0
          ? await this.findLinkIds(type, ownerId, missingIds)
          : new Map<string, string>();

      for (const meter of group) {
        if (meter.attachmentId) {
          linkIds.set(meter.meterId, meter.attachmentId);
        }
      }

      const prices = await this.currencyPricing.priceMany(
        type,
        group.map((meter) => ({
          targetId: linkIds.get(meter.meterId) ?? null,
          eurAmount: Number(meter.unitPriceNetOverride),
        })),
        code,
        { allowMissing: true },
      );

      group.forEach((meter, index) => overrides.set(meter.meterId, prices[index]?.amount ?? null));
    }

    return meters.map((meter, index) => {
      const defaultPrice = defaults[index]?.amount ?? null;
      const hasOverride = overrides.has(meter.meterId);
      const override = hasOverride ? (overrides.get(meter.meterId) ?? null) : null;
      const effective = hasOverride ? override : defaultPrice;

      return {
        ...meter,
        defaultUnitPriceNet: defaultPrice,
        unitPriceNetOverride: override,
        effectiveUnitPriceNet: effective,
        currency: code,
        ...(effective === null ? { priceUnavailable: true } : {}),
      };
    });
  }

  /** Converts a non-catalog EUR amount (e.g. a server type price) into `currency`; `null` without a rate. */
  async deriveAmount(eurAmount: number, currency: string): Promise<number | null> {
    if (normalizeCurrency(currency) === DEFAULT_CURRENCY) {
      return eurAmount;
    }

    const [price] = await this.currencyPricing.priceMany(
      CatalogPriceTargetType.SERVICE_PLAN,
      [{ targetId: null, eurAmount }],
      currency,
      { allowMissing: true },
    );

    return price ? price.amount : null;
  }

  private linkTypeFor(meter: AttachedMeterResponseDto, owner: MeterOwner): MeterLinkType {
    if (owner.kind === 'addon') {
      return CatalogPriceTargetType.ADDON_METER;
    }

    return meter.inherited ? CatalogPriceTargetType.SERVICE_TYPE_METER : CatalogPriceTargetType.SERVICE_PLAN_METER;
  }

  private ownerIdFor(type: MeterLinkType, owner: MeterOwner): string | null {
    if (owner.kind === 'addon') {
      return owner.addonId;
    }

    return type === CatalogPriceTargetType.SERVICE_TYPE_METER ? (owner.serviceTypeId ?? null) : owner.planId;
  }

  private async findLinkIds(
    type: MeterLinkType,
    ownerId: string,
    meters: AttachedMeterResponseDto[],
  ): Promise<Map<string, string>> {
    const rows: Array<{ id: string; meter_id: string }> = await this.dataSource.query(METER_LINK_SQL[type], [
      ownerId,
      meters.map((meter) => meter.meterId),
    ]);

    return new Map((rows ?? []).map((row) => [row.meter_id, row.id]));
  }
}
