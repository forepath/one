import { TaxCategory } from '@decabill/tax-currency-api';
import {
  CUSTOMER_CLOUD_ACCOUNT_MODES,
  CUSTOMER_CLOUD_PRICING_MODES,
  CustomerCloudAccountMode,
  CustomerCloudPricingMode,
} from '@forepath/decabill/backend/util-contributor-host';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { ORDER_HANDLINGS, OrderHandling } from '../shop/constants/shop.constants';

import { DocumentTermsInputDto } from './document-terms.dto';
import { ServicePlanInventoryArticleDto } from './service-plan-inventory-article.dto';
import { ServicePlanOrderingHighlightDto } from './service-plan-ordering-highlight.dto';
import { StartRatesInputDto } from './start-rates.dto';

/** Inherits optional payment / delivery terms (null = global default). */
export class CreateServicePlanDto extends DocumentTermsInputDto {
  /** UUID of a catalog service type, or null/omitted for no deployment. */
  @IsOptional()
  @ValidateIf((_, value) => value != null && value !== '')
  @IsUUID('4', { message: 'Service type ID must be a UUID or null' })
  serviceTypeId?: string | null;

  @IsNotEmpty({ message: 'Name is required' })
  @IsString({ message: 'Name must be a string' })
  name!: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  description?: string;

  @IsNotEmpty({ message: 'Billing interval type is required' })
  @IsEnum(BillingIntervalType, { message: 'Billing interval type must be hour, day, month, year or once' })
  billingIntervalType!: BillingIntervalType;

  @IsNotEmpty({ message: 'Billing interval value is required' })
  @IsInt({ message: 'Billing interval value must be an integer' })
  @Min(1)
  billingIntervalValue!: number;

  @IsOptional()
  @IsInt({ message: 'Billing day of month must be an integer' })
  @Min(1)
  @Max(31)
  billingDayOfMonth?: number;

  @IsOptional()
  @IsBoolean({ message: 'cancelAtPeriodEnd must be a boolean' })
  cancelAtPeriodEnd?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'billInAdvance must be a boolean' })
  billInAdvance?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'autoRecalculatePriceDaily must be a boolean' })
  autoRecalculatePriceDaily?: boolean;

  @IsOptional()
  @IsInt({ message: 'minCommitmentDays must be an integer' })
  @Min(0)
  minCommitmentDays?: number;

  @IsOptional()
  @IsInt({ message: 'noticeDays must be an integer' })
  @Min(0)
  noticeDays?: number;

  /**
   * Currency of `basePrice` and `marginFixed` (default EUR). Other currencies: the canonical EUR prices are derived at
   * today's ECB rate; customers billing in this currency pay the entered price exactly. Not for provider-priced plans.
   */
  @IsOptional()
  @IsKnownCurrency()
  baseCurrency?: string;

  @IsOptional()
  @IsNumberString({}, { message: 'Base price must be a numeric string' })
  basePrice?: string;

  @IsOptional()
  @IsNumberString({}, { message: 'Margin percent must be a numeric string' })
  marginPercent?: string;

  @IsOptional()
  @IsNumberString({}, { message: 'Margin fixed must be a numeric string' })
  marginFixed?: string;

  @IsOptional()
  @IsObject({ message: 'Provider config defaults must be an object' })
  providerConfigDefaults?: Record<string, unknown>;

  @IsOptional()
  @IsArray({ message: 'Ordering highlights must be an array' })
  @ArrayMaxSize(50, { message: 'At most 50 ordering highlights are allowed' })
  @ValidateNested({ each: true })
  @Type(() => ServicePlanOrderingHighlightDto)
  orderingHighlights?: ServicePlanOrderingHighlightDto[];

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'allowCustomerLocationSelection must be a boolean' })
  allowCustomerLocationSelection?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'allowCustomerServerTypeSelection must be a boolean' })
  allowCustomerServerTypeSelection?: boolean;

  @IsOptional()
  @IsArray({ message: 'allowedServerTypes must be an array' })
  @IsString({ each: true, message: 'Each allowed server type must be a string' })
  allowedServerTypes?: string[];

  @IsOptional()
  @IsBoolean({ message: 'allowCustomerOsImageSelection must be a boolean' })
  allowCustomerOsImageSelection?: boolean;

  /** Canonical OS image ids (e.g. ubuntu-26.04) customers may choose; empty = every compatible image. */
  @IsOptional()
  @IsArray({ message: 'allowedOsImages must be an array' })
  @ArrayMaxSize(100)
  @IsString({ each: true, message: 'Each allowed OS image must be a string' })
  @MaxLength(64, { each: true })
  allowedOsImages?: string[];

  @IsOptional()
  @IsBoolean({ message: 'allowCustomerProviderSelection must be a boolean' })
  allowCustomerProviderSelection?: boolean;

  @IsOptional()
  @IsArray({ message: 'allowedProviders must be an array' })
  @IsString({ each: true, message: 'Each allowed provider must be a string' })
  allowedProviders?: string[];

  /**
   * Customer cloud accounts (services run in the customer's own provider account): `prohibited` (default),
   * `optional` or `required`.
   */
  @IsOptional()
  @IsIn(CUSTOMER_CLOUD_ACCOUNT_MODES, { message: 'customerCloudAccountMode must be prohibited, optional or required' })
  customerCloudAccountMode?: CustomerCloudAccountMode;

  /** Whether own domains of the plan's services may / must be in the customer's own DNS account. Default `prohibited`. */
  @IsOptional()
  @IsIn(CUSTOMER_CLOUD_ACCOUNT_MODES, { message: 'customerDnsAccountMode must be prohibited, optional or required' })
  customerDnsAccountMode?: CustomerCloudAccountMode;

  /** Price set of customer cloud subscriptions: `standard` (same prices, default) or `custom`. */
  @IsOptional()
  @IsIn(CUSTOMER_CLOUD_PRICING_MODES, { message: 'customerCloudPricingMode must be standard or custom' })
  customerCloudPricingMode?: CustomerCloudPricingMode;

  /** Custom customer cloud pricing: base price in the plan's base currency (never derived from server types). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud base price must be a numeric string' })
  customerCloudBasePrice?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud margin percent must be a numeric string' })
  customerCloudMarginPercent?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud margin fixed must be a numeric string' })
  customerCloudMarginFixed?: string | null;

  /** Explicit customer cloud prices per period (net) in currencies other than EUR; replaces all of them when sent. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  customerCloudPrices?: CatalogPriceInputDto[];

  /** Setup fee and first rate next to the regular price (the renewal rate). */
  @IsOptional()
  @ValidateNested()
  @Type(() => StartRatesInputDto)
  startRates?: StartRatesInputDto;

  @IsOptional()
  @IsEnum(TaxCategory, { message: 'taxCategory must be standard or reduced' })
  taxCategory?: TaxCategory;

  /** Articles withdrawn per billing period (each issued period invoice raises withdrawal requests). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsArray({ message: 'inventoryArticles must be an array' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ServicePlanInventoryArticleDto)
  inventoryArticles?: ServicePlanInventoryArticleDto[] | null;

  /**
   * Explicit customer prices per billing period (net) in currencies other than EUR; replaces all of them when
   * sent. Currencies without one are derived from the EUR customer price at the ECB rate of the day.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];

  /** `confirmation`: orders wait in `pending_confirmation` until an administrator confirms them. */
  @IsOptional()
  @IsIn(ORDER_HANDLINGS, { message: 'orderHandling must be instant or confirmation' })
  orderHandling?: OrderHandling;
}
