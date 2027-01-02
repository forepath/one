import { type CatalogCurrencyPriceDto, type CatalogPriceDto } from '@decabill/tax-currency-api';
import { TaxCategory } from '@decabill/tax-currency-api';
import type { ServiceKind } from '@forepath/decabill/backend/util-contributor-host';

import { BillingIntervalType, ServicePlanOrderingHighlight } from '../entities/service-plan.entity';
import type { OrderHandling, ServicePlanArticleMode } from '../shop/constants/shop.constants';
import type { ServicePlanImageRefDto } from '../shop/services/service-plan-images.service';

import type { CustomerPricedAttachedMeterDto } from './customer-pricing.dto';
import { DocumentTermsResponseDto, EffectiveDocumentTermsResponseDto } from './document-terms.dto';
import { AttachedMeterResponseDto } from './meter-response.dto';
import type { StartRatesResponse } from './start-rates.dto';
import { WithdrawalPolicyDto } from './withdrawal-policy.dto';

/** Terms fields are the plan's overrides (null = global default). */
export class ServicePlanResponseDto extends DocumentTermsResponseDto {
  id!: string;
  serviceTypeId!: string | null;
  name!: string;
  description?: string;
  billingIntervalType!: BillingIntervalType;
  billingIntervalValue!: number;
  billingDayOfMonth?: number;
  cancelAtPeriodEnd!: boolean;
  /** When true, the period is billed at start (prepaid). */
  billInAdvance!: boolean;
  /**
   * When true, nightly automatic price recalculation from the provider catalog is enabled
   * for this plan (opt-in; default false).
   */
  autoRecalculatePriceDaily!: boolean;
  minCommitmentDays!: number;
  noticeDays!: number;
  /** Admins only (internal). */
  basePrice?: string;
  /** Admins only (internal). */
  marginPercent?: string;
  /** Admins only (internal). */
  marginFixed?: string;
  /**
   * Final net period price (base price plus margins) for the plan's own base price, in `currency`. Customers get it in
   * their billing currency (explicit price, else derived from EUR); `null` with `priceUnavailable`.
   */
  customerPrice!: number | null;
  /** ISO 4217 code of `customerPrice` and the meter prices (EUR for admins: the canonical catalog currency). */
  currency?: string;
  /** No price in `currency` (no explicit price and no exchange rate): the plan cannot be ordered right now. */
  priceUnavailable?: boolean;
  providerConfigDefaults!: Record<string, unknown>;
  orderingHighlights!: ServicePlanOrderingHighlight[];
  /** When true, customers may override region/location in POST /subscriptions requestedConfig if the schema allows. */
  allowCustomerLocationSelection!: boolean;
  /** When true, customers may choose serverType from allowedServerTypes at checkout. */
  allowCustomerServerTypeSelection!: boolean;
  /** Server type ids customers may select when allowCustomerServerTypeSelection is true. */
  allowedServerTypes!: string[];
  /** When true, customers may choose the OS image at checkout. */
  allowCustomerOsImageSelection!: boolean;
  /** Canonical OS image ids customers may choose; empty = every compatible image. */
  allowedOsImages!: string[];
  /** What the plan delivers: a server, or a domain at a registrar (ordered with its name and contacts). */
  serviceKind!: ServiceKind;
  /** When true, customers may choose provider from allowedProviders at checkout. */
  allowCustomerProviderSelection!: boolean;
  /**
   * With customer selection: checkout options.
   * Without: single pinned provider when the service type has multiple providers.
   */
  allowedProviders!: string[];
  /** Providers of the plan the platform can deploy to right now (complete credentials). */
  orderableProviders!: string[];
  /** False when no provider of the plan has credentials and it cannot run in a customer's cloud account. */
  isOrderable!: boolean;
  taxCategory!: TaxCategory;
  /** Admins only: articles handed out with the plan (per period, once, or as lending). */
  inventoryArticles?: Array<{ articleId: string; quantity: number; mode?: ServicePlanArticleMode }>;
  /** `confirmation`: orders wait for an administrator. */
  orderHandling!: OrderHandling;
  /** The plan ships goods: ordering needs a default delivery address. */
  requiresDeliveryAddress!: boolean;
  /**
   * Catalog pictures (first = cover): the plan's own, else those of its first included article with pictures
   * (`articleId` set; read through the shop article pictures).
   */
  images?: ServicePlanImageRefDto[];
  /** Currency the plan is priced in by the admin (EUR prices derived from it on save). */
  baseCurrency!: string;
  /** Admins only: base price / fixed margin as entered in `baseCurrency` (null for EUR plans). */
  baseCurrencyBasePrice?: string | null;
  baseCurrencyMarginFixed?: string | null;
  /** Terms applied to this plan's invoices (plan override, else global default). */
  effectiveDocumentTerms!: EffectiveDocumentTermsResponseDto;
  withdrawalPolicy!: WithdrawalPolicyDto;
  /** Customers: unit prices in `currency` (`CustomerPricedAttachedMeterDto`). */
  meters!: Array<AttachedMeterResponseDto | CustomerPricedAttachedMeterDto>;
  isActive!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
  /** Admins only (internal): explicit customer prices per period (net) in currencies other than EUR. */
  prices?: CatalogPriceDto[];
  /** Whether customers may / must run the service in their own cloud account (`prohibited` | `optional` | `required`). */
  customerCloudAccountMode?: string;
  /** Whether own domains of the services may / must be in the customer's own DNS account (same modes). */
  customerDnsAccountMode?: string;
  /** Price set of customer cloud subscriptions: `standard` or `custom`. */
  customerCloudPricingMode?: string;
  /** Internal: custom customer cloud amounts (EUR) and the entered amounts of a non-EUR base currency. */
  customerCloudBasePrice?: string | null;
  customerCloudMarginPercent?: string | null;
  customerCloudMarginFixed?: string | null;
  customerCloudBaseCurrencyBasePrice?: string | null;
  customerCloudBaseCurrencyMarginFixed?: string | null;
  /** Customer price per period (net) when the service runs in the customer's own cloud account (in `currency`). */
  customerCloudCustomerPrice?: number | null;
  /** Admins only: explicit customer cloud prices per period (net) in currencies other than EUR. */
  customerCloudPrices?: CatalogPriceDto[];

  /** Setup fee and first price per period (net) the customer pays, in `currency`; null: none. */
  customerSetupFee?: number | null;
  customerFirstPrice?: number | null;
  customerCloudCustomerSetupFee?: number | null;
  customerCloudCustomerFirstPrice?: number | null;
  /** Editor values (admins only). */
  startRates?: StartRatesResponse;
  /**
   * Admins only (internal): effective customer price per relevant currency (explicit or derived from
   * `customerPrice` at today's ECB rate; `null` without rate).
   */
  currencyPrices?: CatalogCurrencyPriceDto[];
}
