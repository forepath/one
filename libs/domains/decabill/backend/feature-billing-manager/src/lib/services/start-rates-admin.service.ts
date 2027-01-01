import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable } from '@nestjs/common';

import { CustomerCloudPricingMode } from '../cloud-accounts/constants/customer-cloud.constants';
import { customerCloudPlanPricingView } from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import { CatalogPriceTargetType, catalogPriceDecimals, roundToDecimals } from '../constants/catalog-price.constants';
import type { CatalogPriceDto } from '../dto/catalog-price.dto';
import type { StartRatesInput, StartRatesResponse } from '../dto/start-rates.dto';
import type { AddonEntity } from '../entities/addon.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';

import { CatalogPriceViewsService } from './catalog-price-views.service';
import { CatalogPricesService } from './catalog-prices.service';
import { CurrencyPricingService } from './currency-pricing.service';
import { PricingService } from './pricing.service';

export type StartRatesOwner = 'plan' | 'addon';

type RatedEntity = Pick<
  ServicePlanEntity & AddonEntity,
  | 'setupFee'
  | 'firstBasePrice'
  | 'baseCurrencySetupFee'
  | 'baseCurrencyFirstBasePrice'
  | 'customerCloudSetupFee'
  | 'customerCloudFirstBasePrice'
  | 'customerCloudBaseCurrencySetupFee'
  | 'customerCloudBaseCurrencyFirstBasePrice'
>;

interface RateField {
  /** Request field and EUR column. */
  field: 'setupFee' | 'firstBasePrice' | 'customerCloudSetupFee' | 'customerCloudFirstBasePrice';
  /** Amount as entered in a base currency other than EUR. */
  base:
    | 'baseCurrencySetupFee'
    | 'baseCurrencyFirstBasePrice'
    | 'customerCloudBaseCurrencySetupFee'
    | 'customerCloudBaseCurrencyFirstBasePrice';
  prices: 'setupFeePrices' | 'firstPrices' | 'customerCloudSetupFeePrices' | 'customerCloudFirstPrices';
  target: Record<StartRatesOwner, CatalogPriceTargetType>;
  first: boolean;
  customerCloud: boolean;
}

const T = CatalogPriceTargetType;
const RATE_FIELDS: readonly RateField[] = [
  {
    field: 'setupFee',
    base: 'baseCurrencySetupFee',
    prices: 'setupFeePrices',
    target: { plan: T.SERVICE_PLAN_SETUP, addon: T.ADDON_SETUP },
    first: false,
    customerCloud: false,
  },
  {
    field: 'firstBasePrice',
    base: 'baseCurrencyFirstBasePrice',
    prices: 'firstPrices',
    target: { plan: T.SERVICE_PLAN_FIRST, addon: T.ADDON_FIRST },
    first: true,
    customerCloud: false,
  },
  {
    field: 'customerCloudSetupFee',
    base: 'customerCloudBaseCurrencySetupFee',
    prices: 'customerCloudSetupFeePrices',
    target: { plan: T.SERVICE_PLAN_SETUP_CUSTOMER_CLOUD, addon: T.ADDON_SETUP_CUSTOMER_CLOUD },
    first: false,
    customerCloud: true,
  },
  {
    field: 'customerCloudFirstBasePrice',
    base: 'customerCloudBaseCurrencyFirstBasePrice',
    prices: 'customerCloudFirstPrices',
    target: { plan: T.SERVICE_PLAN_FIRST_CUSTOMER_CLOUD, addon: T.ADDON_FIRST_CUSTOMER_CLOUD },
    first: true,
    customerCloud: true,
  },
];

/**
 * Setup fees and first rates in the plan and add-on editors. Amounts are entered in the item's base currency like the
 * regular price: EUR is derived on save and the entered amount stays the fixed price of that currency.
 */
@Injectable()
export class StartRatesAdminService {
  constructor(
    private readonly currencyPricing: CurrencyPricingService,
    private readonly catalogPrices: CatalogPricesService,
    private readonly priceViews: CatalogPriceViewsService,
    private readonly pricing: PricingService,
  ) {}

  /** Columns of a create or update request: only what it changes. */
  async resolveColumns(params: {
    owner: StartRatesOwner;
    dto: StartRatesInput;
    existing?: (RatedEntity & { baseCurrency?: string | null }) | null;
    baseCurrency: string;
    billingIntervalType?: string | null;
  }): Promise<Partial<RatedEntity>> {
    const { owner, dto, existing } = params;
    const baseCurrency = normalizeCurrency(params.baseCurrency);
    const baseChanged = existing != null && normalizeCurrency(existing.baseCurrency) !== baseCurrency;
    const columns: Partial<RatedEntity> = {};

    for (const rate of RATE_FIELDS) {
      this.priceViews.validateInput(rate.target[owner], dto[rate.prices], baseCurrency);

      if (dto[rate.field] === undefined && !baseChanged) {
        if (hasAmount(existing?.[rate.field])) {
          this.assertRecurring(params.billingIntervalType);
        }

        continue;
      }

      // Amounts that are not sent keep their EUR value when only the base currency changes.
      const entered = dto[rate.field] !== undefined ? dto[rate.field] : existing?.[rate.field];

      if (!hasAmount(entered)) {
        columns[rate.field] = null;
        columns[rate.base] = null;
        continue;
      }

      this.assertRecurring(params.billingIntervalType);

      if (!(Number(entered) >= 0)) {
        throw new BadRequestException('Setup fee and first price must be at least 0');
      }

      columns[rate.field] =
        baseCurrency === DEFAULT_CURRENCY
          ? String(entered)
          : (
              await this.currencyPricing.convert(Number(entered), baseCurrency, DEFAULT_CURRENCY, rate.target[owner])
            ).amount.toFixed(4);
      columns[rate.base] = baseCurrency === DEFAULT_CURRENCY ? null : String(entered);
    }

    return columns;
  }

  /** After the item was saved: explicit amounts per currency; without the rate itself there are none. */
  async syncPrices(
    owner: StartRatesOwner,
    row: (ServicePlanEntity | AddonEntity) & RatedEntity,
    dto: StartRatesInput,
    previousBaseCurrency?: string | null,
  ): Promise<void> {
    const baseCurrency = normalizeCurrency(row.baseCurrency);
    const formerBase = normalizeCurrency(previousBaseCurrency);

    for (const rate of RATE_FIELDS) {
      const target = rate.target[owner];
      const inUse =
        hasAmount(row[rate.field]) &&
        (!rate.customerCloud || row.customerCloudPricingMode === CustomerCloudPricingMode.CUSTOM);

      if (!inUse) {
        await this.catalogPrices.deleteForTarget(target, row.id);
        continue;
      }

      await this.priceViews.save(target, row.id, dto[rate.prices], row.baseCurrency);

      const sent = (dto[rate.prices] ?? []).some((price) => normalizeCurrency(price.currency) === formerBase);

      if (formerBase !== DEFAULT_CURRENCY && formerBase !== baseCurrency && !sent) {
        await this.catalogPrices.delete(target, row.id, formerBase).catch(() => undefined);
      }

      if (baseCurrency !== DEFAULT_CURRENCY && hasAmount(row[rate.base])) {
        await this.catalogPrices.set(
          target,
          row.id,
          baseCurrency,
          roundToDecimals(this.baseCurrencyPrice(owner, row, rate), catalogPriceDecimals(target, baseCurrency)),
        );
      }
    }
  }

  async deletePrices(owner: StartRatesOwner, id: string): Promise<void> {
    for (const rate of RATE_FIELDS) {
      await this.catalogPrices.deleteForTarget(rate.target[owner], id);
    }
  }

  /** Fields of the admin responses. */
  async response(owner: StartRatesOwner, row: RatedEntity & { id: string }): Promise<StartRatesResponse> {
    const response: StartRatesResponse = {};

    for (const rate of RATE_FIELDS) {
      response[rate.field] = row[rate.field] ?? null;
      response[rate.base] = row[rate.base] ?? null;
      response[rate.prices] = hasAmount(row[rate.field]) ? await this.explicitPrices(rate.target[owner], row.id) : [];
    }

    return response;
  }

  private async explicitPrices(target: CatalogPriceTargetType, id: string): Promise<CatalogPriceDto[]> {
    return (await this.priceViews.forTarget(target, id, null, [])).prices;
  }

  /** Plans: customer price of the first interval with the margins in the base currency; else the entered amount. */
  private baseCurrencyPrice(owner: StartRatesOwner, row: ServicePlanEntity | AddonEntity, rate: RateField): number {
    const entered = Number((row as RatedEntity)[rate.base]);

    if (owner === 'addon' || !rate.first) {
      return entered;
    }

    const plan = rate.customerCloud
      ? customerCloudPlanPricingView(row as ServicePlanEntity)
      : (row as ServicePlanEntity);

    return this.pricing.calculate({
      ...plan,
      basePrice: String(entered),
      marginFixed: plan.baseCurrencyMarginFixed ?? undefined,
    } as ServicePlanEntity).totalPrice;
  }

  private assertRecurring(interval: string | null | undefined): void {
    if (interval === BillingIntervalType.ONCE) {
      throw new BadRequestException('One-time plans have a single price: no setup fee or first price');
    }
  }
}

function hasAmount(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && String(value).trim() !== '';
}
