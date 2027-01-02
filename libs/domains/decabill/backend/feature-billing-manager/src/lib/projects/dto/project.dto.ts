import { type CatalogPriceDto } from '@decabill/tax-currency-api';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  CustomerReferencesField,
  CustomerReferencesInputDto,
  type CustomerReferencesResponseDto,
} from '../../dto/customer-reference.dto';
import { IsOptionalNotifyFlag } from '../../dto/document-delivery.dto';
import { IsOptionalDocumentNote } from '../../dto/document-note.dto';
import { ManualInvoiceLineItemDto } from '../../dto/manual-invoice.dto';
import { ProjectPricingModel, ProjectStatus } from '../entities/project.enums';

export class CreateAdminProjectDto {
  @IsUUID('4')
  userId!: string;

  @IsString()
  @Length(1, 255)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  hourlyRateNet!: number;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  targetHours?: number | null;

  /** `hourly` (default), `capped` (hourly up to `priceLimitNet`) or `fixed` (`priceLimitNet` is the fixed price). */
  @IsOptional()
  @IsEnum(ProjectPricingModel)
  pricingModel?: ProjectPricingModel;

  /** Maximum price (`capped`) or fixed price (`fixed`), net. Required for those models; ignored for `hourly`. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.01)
  @Max(99_999_999)
  priceLimitNet?: number | null;

  /** Billable travel: net price per kilometre (`null` = travel distance is not charged). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  travelPricePerKmNet?: number | null;

  /** Billable travel: net price per hour driven (`null` = driving time is not charged). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  travelPricePerHourNet?: number | null;

  /** Explicit hourly rates in other currencies (the project currency is the base; EUR allowed when it is not). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  hourlyRatePrices?: CatalogPriceInputDto[];

  /** Explicit prices per kilometre in other currencies (only with a base price per km). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  travelPricePerKmPrices?: CatalogPriceInputDto[];

  /** Explicit prices per hour driven in other currencies (only with a base price per hour). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  travelPricePerHourPrices?: CatalogPriceInputDto[];

  /** The customer's references (order / contract / project / buyer reference) printed on the project's invoices. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

export class UpdateAdminProjectDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 255)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  hourlyRateNet?: number;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  targetHours?: number | null;

  /** `hourly` (default), `capped` (hourly up to `priceLimitNet`) or `fixed` (`priceLimitNet` is the fixed price). */
  @IsOptional()
  @IsEnum(ProjectPricingModel)
  pricingModel?: ProjectPricingModel;

  /** Maximum price (`capped`) or fixed price (`fixed`), net. Required for those models; ignored for `hourly`. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.01)
  @Max(99_999_999)
  priceLimitNet?: number | null;

  /** Billable travel: net price per kilometre (`null` = travel distance is not charged). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  travelPricePerKmNet?: number | null;

  /** Billable travel: net price per hour driven (`null` = driving time is not charged). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  travelPricePerHourNet?: number | null;

  /** Explicit hourly rates in other currencies (the project currency is the base; EUR allowed when it is not). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  hourlyRatePrices?: CatalogPriceInputDto[];

  /** Explicit prices per kilometre in other currencies (only with a base price per km). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  travelPricePerKmPrices?: CatalogPriceInputDto[];

  /** Explicit prices per hour driven in other currencies (only with a base price per hour). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  travelPricePerHourPrices?: CatalogPriceInputDto[];

  /** The customer's references (order / contract / project / buyer reference) printed on the project's invoices. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

export class ProjectResponseDto {
  id!: string;
  userId!: string;
  name!: string;
  description?: string | null;
  status!: ProjectStatus;
  hourlyRateNet!: number;
  pricingModel!: ProjectPricingModel;
  /** Maximum price (`capped`) or fixed price (`fixed`), net; null for `hourly`. */
  priceLimitNet!: number | null;
  targetHours?: number | null;
  currency!: string;
  /** Net price per kilometre of billable business trips; null = not charged. */
  travelPricePerKmNet!: number | null;
  /** Net price per hour driven; null = not charged. */
  travelPricePerHourNet!: number | null;
  /** Currency the project is billed in, frozen by the first bill; null before (the customer's currency applies). */
  billingCurrency?: string | null;
  /** Admin responses only: explicit rates in other currencies (`currency` is the base). */
  hourlyRatePrices?: CatalogPriceDto[];
  travelPricePerKmPrices?: CatalogPriceDto[];
  travelPricePerHourPrices?: CatalogPriceDto[];
  /** The customer's references ("your reference") used by the project's invoices; null when none. */
  customerReferences!: CustomerReferencesResponseDto | null;
  createdAt!: Date;
  updatedAt!: Date;
}

export class ProjectListItemDto extends ProjectResponseDto {
  unbilledMinutes!: number;
  /** In `amountCurrency`. */
  openBillableAmountNet!: number;
  /**
   * Currency of the amounts of the item: the billing currency (frozen, else the customer's), or the project currency
   * while no exchange rate into the customer's currency exists.
   */
  amountCurrency?: string;
  /** Unbilled billable trips (distance / driving time); null when the project charges no travel. */
  unbilledTravelKm!: number | null;
  unbilledTravelMinutes!: number | null;
}

export class AdminProjectListItemDto extends ProjectListItemDto {
  userEmail?: string;
  /** Billing-profile name (company, else first + last name). */
  customerName?: string;
}

export class PaginatedProjectsResponseDto {
  items!: ProjectListItemDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class PaginatedAdminProjectsResponseDto {
  items!: AdminProjectListItemDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

/** Catalog counts for the customer projects overview KPI (not a single-project detail summary). */
export class ProjectsCatalogSummaryResponseDto {
  total!: number;
  active!: number;
}

export class ProjectSummaryResponseDto {
  projectId!: string;
  /**
   * Currency of every amount of the summary: the billing currency (frozen by the first bill, else the customer's
   * currency), or the project currency while no exchange rate into the customer's currency exists
   * (`billingCurrencyUnavailable` then names the customer's currency).
   */
  amountCurrency?: string;
  billingCurrencyUnavailable?: string | null;
  /** Hourly rate in `amountCurrency` (what the next bill charges per hour). */
  billingHourlyRateNet?: number;
  /** Maximum / fixed price in `amountCurrency`; null for `hourly`. */
  billingPriceLimitNet?: number | null;
  totalTrackedMinutes!: number;
  unbilledMinutes!: number;
  openBillableAmountNet!: number;
  billedAmountNet!: number;
  /** Amount still billable under the maximum / fixed price; null for unlimited hourly projects. */
  remainingPriceNet!: number | null;
  openTicketCount!: number;
  doneTicketCount!: number;
  milestoneCount!: number;
  openMilestoneCount!: number;
  /** Business trips on the project (vehicle logbook): distance and driving time, all / unbilled. */
  totalTravelKm?: number;
  totalTravelMinutes?: number;
  unbilledTravelKm?: number;
  unbilledTravelMinutes?: number;
  unbilledTripCount?: number;
  /** Unbilled travel at the project's travel prices (also included in `openBillableAmountNet`). */
  openTravelAmountNet?: number;
  billedTravelAmountNet?: number;
}

export class BillProjectTimeResponseDto {
  /** Null when the price limit was already exhausted: the entries were marked as covered without an invoice. */
  invoiceId!: string | null;
  invoiceNumber?: string;
  billedMinutes!: number;
  amountNet!: number;
  /** Billed business trips (bill effort). */
  billedTripCount?: number;
  travelKm?: number;
  travelMinutes?: number;
  travelAmountNet?: number;
  /** Currency of the invoice (the project's billing currency). */
  currency?: string;
}

export class BillProjectTimeDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;

  @IsOptional()
  @IsUUID('4', { message: 'Subscription ID must be a valid UUID' })
  subscriptionId?: string;

  /** Fixed-price projects only: instalment to bill (defaults to the whole remaining fixed price). */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.01)
  amountNet?: number;

  @IsOptional()
  @IsArray({ message: 'Line items must be an array' })
  @ValidateNested({ each: true })
  @Type(() => ManualInvoiceLineItemDto)
  lineItems?: ManualInvoiceLineItemDto[];

  /** Optional document note printed on the project invoice and embedded as invoice note (BT-22). */
  @IsOptionalDocumentNote()
  note?: string | null;

  /** Email the invoice (with effort report) to the customer right away. Default `true`; `false` bills silently. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;

  /** Bill the unbilled time entries of the range (default `true`). */
  @IsOptional()
  @IsBoolean()
  includeTime?: boolean;

  /** Bill the unbilled business trips of the range at the project's travel prices (default `true`). */
  @IsOptional()
  @IsBoolean()
  includeTravel?: boolean;
}

export class ProjectEffortReportRequestDto {
  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;

  @IsOptional()
  @Type(() => Boolean)
  unbilledOnly?: boolean;
}

export class ProjectUnbilledTimeBoundsDto {
  from?: Date | null;
  to?: Date | null;
  entryCount!: number;
  /** Unbilled billable trips (only when the project has a travel price); `from` / `to` cover them too. */
  tripCount?: number;
  /** Currency the next bill is issued in (frozen, else the customer's billing currency). */
  billingCurrency?: string;
  /** Rates of the next bill in `billingCurrency`; null when no exchange rate exists yet (billing answers 400). */
  billingRates?: {
    hourlyRateNet: number;
    travelPricePerKmNet: number | null;
    travelPricePerHourNet: number | null;
    priceLimitNet: number | null;
  } | null;
}
