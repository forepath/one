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
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsIn,
} from 'class-validator';

/** Cost of an hour in one currency. */
export class EmployeeRateDto {
  @IsKnownCurrency()
  currency!: string;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  amount!: number;
}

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
  @Type(() => EmployeeRateDto)
  hourlyCostRatePrices?: EmployeeRateDto[];
}

export class UpdateEmployeeProfileDto extends EmployeeProfileFieldsDto {}

export class CreateAdminEmployeeProfileDto extends EmployeeProfileFieldsDto {
  /** Admin or manager account of the current tenant without an employee profile. */
  @IsUUID('4', { message: 'User ID must be a valid UUID' })
  userId!: string;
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
