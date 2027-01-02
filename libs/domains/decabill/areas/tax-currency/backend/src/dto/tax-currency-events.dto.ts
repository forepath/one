import { VatIdValidationStatus } from '@decabill/tax-currency-api';
import { IsIn, IsInt, IsNumber, IsOptional, IsString } from 'class-validator';

/** The sales to consumers in other EU countries passed the threshold of a year. */
export class OssThresholdExceededPayload {
  @IsString()
  tenantId!: string;

  @IsInt()
  calendarYear!: number;

  @IsNumber()
  crossBorderB2cNetTotal!: number;

  @IsNumber()
  thresholdEur!: number;
}

/** A VAT id was checked, or could not be checked. */
export class VatIdCheckedPayload {
  @IsString()
  profileId!: string;

  @IsString()
  userId!: string;

  /** Only the country and the last characters. */
  @IsOptional()
  @IsString()
  vatIdMasked!: string | null;

  @IsIn(Object.values(VatIdValidationStatus))
  status!: VatIdValidationStatus;
}
