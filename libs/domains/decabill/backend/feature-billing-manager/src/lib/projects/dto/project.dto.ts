import { Type } from 'class-transformer';
import {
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

import { IsOptionalNotifyFlag } from '../../dto/document-delivery.dto';
import { IsOptionalDocumentNote } from '../../dto/document-note.dto';
import { ManualInvoiceLineItemDto } from '../../dto/manual-invoice.dto';
import { IsKnownCurrency } from '../../utils/known-currency.validator';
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
  createdAt!: Date;
  updatedAt!: Date;
}

export class ProjectListItemDto extends ProjectResponseDto {
  unbilledMinutes!: number;
  openBillableAmountNet!: number;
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
}
