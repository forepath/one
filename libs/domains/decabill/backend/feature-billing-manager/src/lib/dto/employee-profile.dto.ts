import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { OUTPUT_LANGUAGES } from '@forepath/shared/backend/util-i18n';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsIn,
} from 'class-validator';

import type { CustomerTrustLevel } from '../trust-score/trust-score.types';

import { CatalogPriceInputDto, type CatalogPriceDto } from './catalog-price.dto';

/** Editable fields of an employee profile (the number, user and tenant are never part of a request). */
export class EmployeeProfileFieldsDto {
  @IsOptional()
  @IsString({ message: 'First name must be a string' })
  @MaxLength(255, { message: 'First name must be at most 255 characters' })
  firstName?: string;

  @IsOptional()
  @IsString({ message: 'Last name must be a string' })
  @MaxLength(255, { message: 'Last name must be at most 255 characters' })
  lastName?: string;

  @IsOptional()
  @IsString({ message: 'Address line 1 must be a string' })
  @MaxLength(255, { message: 'Address line 1 must be at most 255 characters' })
  addressLine1?: string;

  @IsOptional()
  @IsString({ message: 'Address line 2 must be a string' })
  @MaxLength(255, { message: 'Address line 2 must be at most 255 characters' })
  addressLine2?: string;

  @IsOptional()
  @IsString({ message: 'Postal code must be a string' })
  @MaxLength(30, { message: 'Postal code must be at most 30 characters' })
  postalCode?: string;

  @IsOptional()
  @IsString({ message: 'City must be a string' })
  @MaxLength(255, { message: 'City must be at most 255 characters' })
  city?: string;

  @IsOptional()
  @IsString({ message: 'State must be a string' })
  @MaxLength(255, { message: 'State must be at most 255 characters' })
  state?: string;

  /** ISO 3166-1 alpha-2; the console sends '' to clear it. */
  @IsOptional()
  @ValidateIf((_, value) => value !== '')
  @IsString({ message: 'Country must be a string' })
  @Length(2, 2, { message: 'Country must be ISO 3166-1 alpha-2' })
  country?: string;

  /** Optional; the console sends '' for "no email" (also used to clear it), so only non-empty values are checked. */
  @IsOptional()
  @ValidateIf((_, value) => value !== '')
  @IsEmail({}, { message: 'Email must be valid' })
  @MaxLength(255, { message: 'Email must be at most 255 characters' })
  email?: string;

  @IsOptional()
  @IsString({ message: 'Phone must be a string' })
  @MaxLength(50, { message: 'Phone must be at most 50 characters' })
  phone?: string;

  /** Preferred output language of documents and emails addressed to the employee (`en`, `de`); '' / null = default. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsIn(OUTPUT_LANGUAGES, { message: 'Language must be one of: en, de' })
  language?: string | null;

  /** Internal hourly cost rate (net) in `hourlyCostRateCurrency`; `null` removes it. Admin-only HR data. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 }, { message: 'Hourly cost rate must be a number with at most 4 decimals' })
  @Min(0)
  @Max(99_999_999)
  hourlyCostRateNet?: number | null;

  /** Currency of the hourly cost rate (default: the tenant's functional currency). */
  @IsOptional()
  @IsKnownCurrency()
  hourlyCostRateCurrency?: string;

  /** Explicit hourly cost rates in other currencies (instead of converting at the day's rate). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CatalogPriceInputDto)
  hourlyCostRatePrices?: CatalogPriceInputDto[];
}

export class UpdateEmployeeProfileDto extends EmployeeProfileFieldsDto {}

export class CreateAdminEmployeeProfileDto extends EmployeeProfileFieldsDto {
  /** Admin or manager account of the current tenant without an employee profile. */
  @IsUUID('4', { message: 'User ID must be a valid UUID' })
  userId!: string;
}

export class AddEmployeeProfileCustomDataDto {
  @IsString()
  @Length(1, 64)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'Key must contain only letters, numbers, dots, underscores, or hyphens',
  })
  key!: string;

  @IsString()
  @MaxLength(4096)
  value!: string;
}

export class UpdateEmployeeProfileCustomDataDto {
  @IsString()
  @MaxLength(4096)
  value!: string;
}

/** Own employee profile (read-only for its admin / manager; shown as the employee number in admin mode). */
export class EmployeeProfileResponseDto {
  id!: string;
  userId!: string;
  employeeNumber!: string;
  firstName?: string | null;
  lastName?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  /** Preferred output language; null = tenant default language. */
  language?: string | null;
  isComplete!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class AdminEmployeeProfileListItemDto extends EmployeeProfileResponseDto {
  /** Login email of the account (null when the account was deleted). */
  userEmail?: string | null;
  /** Current role of the account (null when the account was deleted). */
  userRole?: string | null;
  /** The account is no longer an admin or manager (or was deleted). */
  isFormer!: boolean;
  /** Internal hourly cost rate (net); null = none. */
  hourlyCostRateNet?: number | null;
  hourlyCostRateCurrency?: string | null;
  /** Stored trust snapshot (same scale and traffic light as customer profiles). */
  trustScore?: number | null;
  trustLevel?: CustomerTrustLevel | null;
  trustScoreUpdatedAt?: Date | null;
}

export class AdminEmployeeProfileDetailDto extends AdminEmployeeProfileListItemDto {
  numberScope!: string;
  customData!: Record<string, string>;
  /** Explicit hourly cost rates in other currencies. */
  hourlyCostRatePrices?: CatalogPriceDto[];
}

/** `POST /admin/billing/employee-profiles/{id}/revalue`: values the employee's hours of a period again. */
export class RevalueEmployeeCostsDto {
  /** First day (YYYY-MM-DD, inclusive); omitted = from the beginning. */
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  /** Last day (YYYY-MM-DD, inclusive); omitted = up to today. */
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

export interface RevalueEmployeeCostsResponseDto {
  /** Time entries and trips whose frozen rate was cleared. */
  cleared: number;
  /** Time entries and trips valued again (the rest has no rate or exchange rate yet). */
  valued: number;
}

export class PaginatedAdminEmployeeProfilesResponseDto {
  items!: AdminEmployeeProfileListItemDto[];
  total!: number;
  limit!: number;
  offset!: number;
}
