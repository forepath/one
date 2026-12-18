import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  CUSTOMER_REFERENCE_KINDS,
  CUSTOMER_REFERENCE_LABEL_MAX_LENGTH,
  CUSTOMER_REFERENCE_MAX_LENGTH,
  CustomerReferenceKind,
  ReferenceDocumentOwner,
} from '../constants/customer-reference.constants';
import type { NotificationRoute } from '../constants/notification-routing.constants';

import { NotificationRouteDto, NotificationRouteField } from './notification-routing.dto';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_MESSAGE = 'Dates must be given as YYYY-MM-DD';

/**
 * The customer's references on a document ("your reference"). Every field is optional; empty strings / null clear a
 * field where the endpoint replaces the references, and are ignored where it merges them (offer acceptance).
 */
export class CustomerReferencesInputDto {
  /** Purchase order reference (BT-13). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH)
  orderReference?: string | null;

  /** Date of the customer's order (`YYYY-MM-DD`). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(ISO_DATE_PATTERN, { message: ISO_DATE_MESSAGE })
  orderDate?: string | null;

  /** Contract reference (BT-12). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH)
  contractReference?: string | null;

  /** Project reference (BT-11). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH)
  projectReference?: string | null;

  /** Buyer reference (BT-10) of this document; overrides the customer profile value. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH)
  buyerReference?: string | null;
}

/** Nested `customerReferences` field shared by the order / document DTOs. */
export function CustomerReferencesField(): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    IsOptional()(target, propertyKey);
    ValidateNested()(target, propertyKey);
    Type(() => CustomerReferencesInputDto)(target, propertyKey);
  };
}

export interface CustomerReferencesResponseDto {
  orderReference: string | null;
  orderDate: string | null;
  contractReference: string | null;
  projectReference: string | null;
  buyerReference: string | null;
}

/** `PUT /subscriptions/:id/references` (and the admin route): references of the subscription's future invoices. */
export class UpdateDocumentReferencesDto {
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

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

/** Multipart fields next to the uploaded `file`. */
export class UploadReferenceDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(CUSTOMER_REFERENCE_LABEL_MAX_LENGTH)
  caption?: string;
}

export interface ReferenceDocumentResponseDto {
  id: string;
  ownerType: ReferenceDocumentOwner;
  ownerId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  caption: string | null;
  uploadedByAdmin: boolean;
  /** The document can still be deleted (its reference is not used by a final document). */
  deletable: boolean;
  createdAt: Date;
}

export interface CustomerReferenceResponseDto {
  id: string;
  userId: string;
  kind: CustomerReferenceKind;
  value: string;
  issuedOn: string | null;
  validUntil: string | null;
  label: string | null;
  /** Route of invoice based emails of documents carrying this reference (null = profile routing applies). */
  notificationRoute: NotificationRoute | null;
  createdByAdmin: boolean;
  /** Used by an accepted offer, a subscription, a project, an article order or an issued invoice. */
  inUse: boolean;
  documents: ReferenceDocumentResponseDto[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerReferenceListResponseDto {
  items: CustomerReferenceResponseDto[];
  total: number;
}
