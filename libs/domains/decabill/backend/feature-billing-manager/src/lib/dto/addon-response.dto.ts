import { type CatalogCurrencyPriceDto, type CatalogPriceDto } from '@decabill/tax-currency-api';

import type { AddonImplementationType } from '../entities/addon.entity';
import type { BillingIntervalType } from '../entities/service-plan.entity';

import type { ChildAddonLinkDto } from './child-addons.dto';
import type { CustomerPricedAttachedMeterDto } from './customer-pricing.dto';
import type { AttachedMeterResponseDto } from './meter-response.dto';
import type { ScriptOrderFieldDto } from './script-response.dto';
import type { StartRatesResponse } from './start-rates.dto';

export class AddonResponseDto {
  id!: string;
  key!: string;
  name!: string;
  description?: string | null;
  implementationType!: AddonImplementationType;
  moduleKey?: string | null;
  scriptTemplate?: string | null;
  deprovisionScriptTemplate?: string | null;
  metricsScriptTemplate?: string | null;
  configSchema!: Record<string, unknown>;
  /** Decrypted defaults; only included on admin GET by id / create / update. */
  defaultValues?: Record<string, string>;
  compatibleProviders!: string[];
  /** OS images the addon works on (ids, globs, comparisons). Empty = every image. */
  compatibleOsImages!: string[];
  /** Integrated (first-party) catalog add-on: always active, not deletable, identity locked. */
  integrated!: boolean;
  basePrice?: string | null;
  /** Admins: currency the addon is priced in and the price as entered in it (null for EUR addons). */
  baseCurrency?: string;
  baseCurrencyBasePrice?: string | null;
  priceIntervalType?: BillingIntervalType | null;
  priceIntervalValue?: number | null;
  meters!: AttachedMeterResponseDto[];
  /** Addons selected together with this one (admin-managed). */
  childAddonIds!: string[];
  /** Subset of childAddonIds that cannot be deselected while this addon is selected. */
  mandatoryChildAddonIds!: string[];
  /** Children declared by the addon's code module (read-only). */
  declaredChildAddons!: ChildAddonLinkDto[];
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  /** Explicit base prices in currencies other than EUR (the EUR price is `basePrice`). */
  prices?: CatalogPriceDto[];
  /** Price set on customer cloud subscriptions: `standard` or `custom`. */
  customerCloudPricingMode?: string;
  /** Custom customer cloud base price (EUR) and the entered amount of a non-EUR base currency. */
  customerCloudBasePrice?: string | null;
  customerCloudBaseCurrencyBasePrice?: string | null;
  /** Explicit customer cloud base prices in currencies other than EUR. */
  customerCloudPrices?: CatalogPriceDto[];

  startRates?: StartRatesResponse;
  /** Effective base price per relevant currency (explicit or derived from EUR, `null` without rate). */
  currencyPrices?: CatalogCurrencyPriceDto[];
}

/** Customer-facing addon option for a plan (order form). */
export class PlanAddonOptionDto {
  id!: string;
  key!: string;
  name!: string;
  description?: string | null;
  implementationType!: AddonImplementationType;
  basePrice?: string | null;
  priceIntervalType?: BillingIntervalType | null;
  priceIntervalValue?: number | null;
  /** Period-normalized price for the plan's billing interval, in `currency` (`null` with `priceUnavailable`). */
  periodPrice!: number | null;
  /** ISO 4217 code of `basePrice` / `periodPrice` / meter prices (customer currency; EUR for admins). */
  currency?: string;
  /** No price in `currency` (no explicit price and no exchange rate): the addon cannot be ordered right now. */
  priceUnavailable?: boolean;
  /** Customer-visible config fields (no secret values). */
  orderFields!: ScriptOrderFieldDto[];
  /** Attached usage meters (read-only on customer order); unit prices in `currency`. */
  meters!: Array<AttachedMeterResponseDto | CustomerPricedAttachedMeterDto>;
  /** When true, the addon is required for this plan and cannot be deselected. */
  mandatory!: boolean;
  /** Effective child addons (stored and module-declared) selected together with this addon. */
  childAddons!: ChildAddonLinkDto[];
  /** Only orderable as a mandatory child of another selected addon or of the provisioning option. */
  onlyAsChild?: boolean;
  /** Provider ids this addon supports; empty means all addon-capable providers. */
  compatibleProviders!: string[];
  /** OS images the addon works on (ids, globs, comparisons). Empty = every image. */
  compatibleOsImages!: string[];
}
