import {
  CUSTOMER_REFERENCE_KINDS,
  CUSTOMER_REFERENCE_LABEL_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerReferenceKind,
} from '@decabill/profiles-api';
import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';

import { NotificationRouteDto, NotificationRouteField } from './notification-routing.dto';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_MESSAGE = 'Dates must be given as YYYY-MM-DD';

/** `POST /customer-references`: registers a reference (returns the existing entry for a known kind + value). */
export class CreateCustomerReferenceDto {
  @IsIn(CUSTOMER_REFERENCE_KINDS, { message: 'Unknown reference kind' })
  kind!: CustomerReferenceKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH)
  value!: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(ISO_DATE_PATTERN, { message: ISO_DATE_MESSAGE })
  issuedOn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(ISO_DATE_PATTERN, { message: ISO_DATE_MESSAGE })
  validUntil?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_LABEL_MAX_LENGTH)
  label?: string | null;

  /** Recipient (plus carbon copies) of invoice based emails of documents carrying this reference. */
  @NotificationRouteField()
  notificationRoute?: NotificationRouteDto | null;
}

/** `POST /admin/billing/customer-references`: like the customer route, for a customer chosen by the admin. */
export class AdminCreateCustomerReferenceDto extends CreateCustomerReferenceDto {
  @IsString()
  @IsNotEmpty()
  userId!: string;
}

/** `PATCH /customer-references/:id`: the value is fixed (documents keep their snapshot); dates and label change. */
export class UpdateCustomerReferenceDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(ISO_DATE_PATTERN, { message: ISO_DATE_MESSAGE })
  issuedOn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(ISO_DATE_PATTERN, { message: ISO_DATE_MESSAGE })
  validUntil?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_LABEL_MAX_LENGTH)
  label?: string | null;

  /** Recipient (plus carbon copies) of invoice based emails of documents carrying this reference; `null` clears. */
  @NotificationRouteField()
  notificationRoute?: NotificationRouteDto | null;
}
