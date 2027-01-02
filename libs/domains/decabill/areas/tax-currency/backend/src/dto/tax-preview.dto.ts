import type { TaxCategory, TaxPreviewLineItem, TaxPreviewRequest } from '@decabill/tax-currency-api';
import { Type } from 'class-transformer';
import { IsArray, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';

export class TaxPreviewLineItemDto implements TaxPreviewLineItem {
  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  @Min(0)
  quantity!: number;

  @IsNumber()
  unitPriceNet!: number;

  @IsOptional()
  @IsString()
  taxCategory?: TaxCategory;
}

export class TaxPreviewRequestDto implements TaxPreviewRequest {
  /** When set (admin), resolve tax for this customer. When omitted, issuer domestic rates. */
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TaxPreviewLineItemDto)
  lineItems?: TaxPreviewLineItemDto[];
}
