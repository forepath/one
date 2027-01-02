import { CUSTOMER_REFERENCE_LABEL_MAX_LENGTH, CUSTOMER_REFERENCE_MAX_LENGTH } from '@decabill/profiles-api';
import { Type } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';

import { ReferenceDocumentOwner } from '../constants/customer-reference.constants';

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
