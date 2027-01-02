import { METER_AGGREGATORS, type MeterAggregator } from '@forepath/decabill/backend/util-contributor-host';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateMeterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  key!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  unitLabel?: string;

  @IsIn(METER_AGGREGATORS)
  aggregator!: MeterAggregator;

  @IsNumber()
  @Min(0)
  defaultUnitPriceNet!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  defaultIncludedUsage?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /**
   * Explicit unit prices (net) in currencies other than EUR; replaces all of them when sent. Currencies without one
   * are derived from the EUR price at the ECB rate of the day.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];
}

export class UpdateMeterDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  unitLabel?: string | null;

  @IsOptional()
  @IsIn(METER_AGGREGATORS)
  aggregator?: MeterAggregator;

  @IsOptional()
  @IsNumber()
  @Min(0)
  defaultUnitPriceNet?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  defaultIncludedUsage?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /**
   * Explicit unit prices (net) in currencies other than EUR; replaces all of them when sent. Currencies without one
   * are derived from the EUR price at the ECB rate of the day.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];
}

export class AttachMeterDto {
  @IsUUID('4')
  meterId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPriceNet?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  includedUsage?: number | null;

  /**
   * Explicit unit prices (net) of this override in currencies other than EUR; replaces all of them when sent. Needs
   * an own `unitPriceNet`; removed when the override is cleared.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];

  /** Customer cloud price set: unit price (net, EUR) on customer cloud subscriptions; null clears (⇒ standard). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  customerCloudUnitPriceNet?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  customerCloudIncludedUsage?: number | null;

  /** Explicit customer cloud unit prices in currencies other than EUR (need an own customer cloud unit price). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  customerCloudPrices?: CatalogPriceInputDto[];
}

export class UpdateAttachedMeterDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPriceNet?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  includedUsage?: number | null;

  /**
   * Explicit unit prices (net) of this override in currencies other than EUR; replaces all of them when sent. Needs
   * an own `unitPriceNet`; removed when the override is cleared.
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  prices?: CatalogPriceInputDto[];

  /** Customer cloud price set: unit price (net, EUR) on customer cloud subscriptions; null clears (⇒ standard). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  customerCloudUnitPriceNet?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  customerCloudIncludedUsage?: number | null;

  /** Explicit customer cloud unit prices in currencies other than EUR (need an own customer cloud unit price). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  customerCloudPrices?: CatalogPriceInputDto[];
}

export class MeterAttachmentInputDto {
  @IsUUID('4')
  meterId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPriceNet?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  includedUsage?: number | null;
}
