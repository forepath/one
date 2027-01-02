import { type CatalogPriceDto } from '@decabill/tax-currency-api';
import { CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import { IsArray, IsNumberString, IsOptional, ValidateIf, ValidateNested } from 'class-validator';

/** Setup fee and first rate of the standard price set, in the item's base currency; null removes one. */
export interface StartRatesInput {
  setupFee?: string | null;
  firstBasePrice?: string | null;
  /** Explicit amounts in other currencies (first rate of plans: the customer price per billing period). */
  setupFeePrices?: CatalogPriceInputDto[];
  firstPrices?: CatalogPriceInputDto[];
  customerCloudSetupFee?: string | null;
  customerCloudFirstBasePrice?: string | null;
  customerCloudSetupFeePrices?: CatalogPriceInputDto[];
  customerCloudFirstPrices?: CatalogPriceInputDto[];
}

export interface StartRatesResponse {
  setupFee?: string | null;
  firstBasePrice?: string | null;
  baseCurrencySetupFee?: string | null;
  baseCurrencyFirstBasePrice?: string | null;
  setupFeePrices?: CatalogPriceDto[];
  firstPrices?: CatalogPriceDto[];
  customerCloudSetupFee?: string | null;
  customerCloudFirstBasePrice?: string | null;
  customerCloudBaseCurrencySetupFee?: string | null;
  customerCloudBaseCurrencyFirstBasePrice?: string | null;
  customerCloudSetupFeePrices?: CatalogPriceDto[];
  customerCloudFirstPrices?: CatalogPriceDto[];
}

/** `startRates` of plan and add-on requests; fields that are not sent stay as they are. */
export class StartRatesInputDto implements StartRatesInput {
  /** Charged once when the service starts (net, base currency). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Setup fee must be a numeric string' })
  setupFee?: string | null;

  /** Base price of the first full interval; without it the base price applies from the start. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'First base price must be a numeric string' })
  firstBasePrice?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  setupFeePrices?: CatalogPriceInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  firstPrices?: CatalogPriceInputDto[];

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud setup fee must be a numeric string' })
  customerCloudSetupFee?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumberString({}, { message: 'Customer cloud first base price must be a numeric string' })
  customerCloudFirstBasePrice?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  customerCloudSetupFeePrices?: CatalogPriceInputDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  customerCloudFirstPrices?: CatalogPriceInputDto[];
}
