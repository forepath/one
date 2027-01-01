import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  CUSTOMER_CLOUD_PRICING_MODES,
  CustomerCloudPricingMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import type { AddonImplementationType } from '../entities/addon.entity';
import { BillingIntervalType, RECURRING_BILLING_INTERVAL_TYPES } from '../entities/service-plan.entity';
import { MAX_CHILD_ADDONS } from '../utils/addon-children.utils';
import { MAX_OS_IMAGE_PATTERN_LENGTH, MAX_OS_IMAGE_PATTERNS } from '../utils/os-image.utils';

import { CatalogPriceInputDto } from './catalog-price.dto';
import { StartRatesInputDto } from './start-rates.dto';

const IMPLEMENTATION_TYPES: AddonImplementationType[] = ['module', 'script'];
/** Add-ons always bill per recurring interval (`once` is a plan-only interval). */
const INTERVAL_TYPES = [...RECURRING_BILLING_INTERVAL_TYPES];

export class CreateAddonDto {
  @IsNotEmpty({ message: 'Key is required' })
  @IsString({ message: 'Key must be a string' })
  key!: string;

  @IsNotEmpty({ message: 'Name is required' })
  @IsString({ message: 'Name must be a string' })
  name!: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  description?: string;

  @IsNotEmpty({ message: 'Implementation type is required' })
  @IsIn(IMPLEMENTATION_TYPES, { message: 'Invalid implementation type' })
  implementationType!: AddonImplementationType;

  @ValidateIf((dto: CreateAddonDto) => dto.implementationType === 'module')
  @IsNotEmpty({ message: 'Module key is required for module addons' })
  @IsString({ message: 'Module key must be a string' })
  moduleKey?: string;

  @ValidateIf((dto: CreateAddonDto) => dto.implementationType === 'script')
  @IsNotEmpty({ message: 'Script template is required for script addons' })
  @IsString({ message: 'Script template must be a string' })
  scriptTemplate?: string;

  @IsOptional()
  @IsString({ message: 'Deprovision script template must be a string' })
  deprovisionScriptTemplate?: string;

  @IsOptional()
  @IsString({ message: 'Metrics script template must be a string' })
  @MaxLength(65536)
  metricsScriptTemplate?: string;

  @IsOptional()
  @IsObject({ message: 'Config schema must be an object' })
  configSchema?: Record<string, unknown>;

  @IsOptional()
  @IsObject({ message: 'Default values must be an object' })
  defaultValues?: Record<string, string>;

  @IsOptional()
  @IsArray({ message: 'Compatible providers must be an array' })
  @ArrayUnique()
  @IsString({ each: true, message: 'Each compatible provider must be a string' })
  compatibleProviders?: string[];

  /**
   * OS images this is compatible with: canonical ids (ubuntu-26.04), globs (ubuntu-*) or version comparisons
   * (ubuntu>=24.04). Empty = every image.
   */
  @IsOptional()
  @IsArray({ message: 'compatibleOsImages must be an array' })
  @ArrayMaxSize(MAX_OS_IMAGE_PATTERNS)
  @ArrayUnique()
  @IsString({ each: true, message: 'Each compatible OS image must be a string' })
  @MaxLength(MAX_OS_IMAGE_PATTERN_LENGTH, { each: true })
  compatibleOsImages?: string[];

  /** Currency of `basePrice` (default EUR); other currencies derive the EUR price at today's ECB rate on save. */
  @IsOptional()
  @IsKnownCurrency()
  baseCurrency?: string;

  @IsOptional()
  @IsNumberString({}, { message: 'Base price must be a numeric string' })
  basePrice?: string;

  @ValidateIf((dto: CreateAddonDto) => dto.basePrice !== undefined && dto.basePrice !== null && dto.basePrice !== '')
  @IsIn(INTERVAL_TYPES, { message: 'Invalid price interval type' })
  priceIntervalType?: BillingIntervalType;

  @ValidateIf((dto: CreateAddonDto) => dto.basePrice !== undefined && dto.basePrice !== null && dto.basePrice !== '')
  @Type(() => Number)
  @IsInt({ message: 'Price interval value must be an integer' })
  @Min(1, { message: 'Price interval value must be at least 1' })
  priceIntervalValue?: number;

  /** Addons selected together with this one (UUIDs of active catalog addons). */
  @IsOptional()
  @IsArray({ message: 'childAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each child addon id must be a UUID' })
  childAddonIds?: string[];

  /** Subset of childAddonIds that cannot be deselected while this one is selected. */
  @IsOptional()
  @IsArray({ message: 'mandatoryChildAddonIds must be an array' })
  @ArrayMaxSize(MAX_CHILD_ADDONS)
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each mandatory child addon id must be a UUID' })
  mandatoryChildAddonIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;

  /**
   * Explicit base prices in currencies other than EUR; replaces all of them when sent. Currencies without one are
   * derived from `basePrice` at the ECB rate of the day.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];

  /** Price set on customer cloud subscriptions: `standard` (same price, default) or `custom`. */
  @IsOptional()
  @IsIn(CUSTOMER_CLOUD_PRICING_MODES, { message: 'customerCloudPricingMode must be standard or custom' })
  customerCloudPricingMode?: CustomerCloudPricingMode;

  /** Custom customer cloud pricing: base price in the addon's base currency. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud base price must be a numeric string' })
  customerCloudBasePrice?: string | null;

  /** Explicit customer cloud base prices in currencies other than EUR; replaces all of them when sent. */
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
}
