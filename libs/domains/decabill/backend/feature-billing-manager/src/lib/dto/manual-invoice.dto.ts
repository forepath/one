import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import type { DocumentDeliveryChannel } from '../constants/document-delivery.constants';
import { PAYMENT_DUE_DAYS_MAX } from '../constants/document-terms.constants';
import { TaxCategory } from '../constants/tax-category.constants';

import { CustomerReferencesField, CustomerReferencesInputDto } from './customer-reference.dto';
import { IsOptionalNotifyFlag } from './document-delivery.dto';
import { IsOptionalDocumentNote } from './document-note.dto';
import { DeliveryTermsInputDto } from './document-terms.dto';
import { InvoiceDetailResponseDto } from './invoice-detail-response.dto';

export class ManualInvoiceLineItemDto {
  @IsString({ message: 'Description must be a string' })
  description!: string;

  @IsNumber({}, { message: 'Quantity must be a number' })
  @Min(0.0001, { message: 'Quantity must be greater than zero' })
  quantity!: number;

  @IsNumber({}, { message: 'Unit price must be a number' })
  unitPriceNet!: number;

  @IsOptional()
  @IsEnum(TaxCategory, { message: 'Tax category must be standard or reduced' })
  taxCategory?: TaxCategory;

  /** Article position: issuing the invoice raises an inventory withdrawal request for `quantity`. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Inventory article ID must be a valid UUID' })
  inventoryArticleId?: string | null;

  /** Cost accounting: explicit cost center of this line (internal; never printed). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Cost center ID must be a valid UUID' })
  costCenterId?: string | null;
}

export class CreateManualInvoiceDto {
  @IsUUID('4', { message: 'User ID must be a valid UUID' })
  userId!: string;

  @IsOptional()
  @IsUUID('4', { message: 'Subscription ID must be a valid UUID' })
  subscriptionId?: string;

  @IsArray({ message: 'Line items must be an array' })
  @ArrayMinSize(1, { message: 'At least one line item is required' })
  @ValidateNested({ each: true })
  @Type(() => ManualInvoiceLineItemDto)
  lineItems!: ManualInvoiceLineItemDto[];

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  /** Optional document note printed on the invoice and embedded as invoice note (BT-22). */
  @IsOptionalDocumentNote()
  note?: string | null;

  /** The customer's references (order / contract / project / buyer reference); omitted: the subscription's. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

export class UpdateManualInvoiceDto {
  @IsArray({ message: 'Line items must be an array' })
  @ArrayMinSize(1, { message: 'At least one line item is required' })
  @ValidateNested({ each: true })
  @Type(() => ManualInvoiceLineItemDto)
  lineItems!: ManualInvoiceLineItemDto[];

  /** Document note; omitted keeps the stored note, null or blank removes it. */
  @IsOptionalDocumentNote()
  note?: string | null;

  /** The customer's references; omitted keeps the stored ones, an empty object removes them. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;
}

/**
 * Payment terms (`dueInDays`) and delivery terms for this invoice. Omitted values inherit from the subscription's
 * service plan, then the global default.
 */
export class IssueManualInvoiceDto extends DeliveryTermsInputDto {
  @IsOptional()
  @IsInt({ message: 'Due in days must be an integer' })
  @Min(0, { message: 'Due in days must be at least 0' })
  @Max(PAYMENT_DUE_DAYS_MAX, { message: `Due in days must be at most ${PAYMENT_DUE_DAYS_MAX}` })
  dueInDays?: number | null;

  /** Email the invoice to the customer right away. Default `true`; `false` issues silently (send later). */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;
}

export class ManualInvoiceDetailResponseDto extends InvoiceDetailResponseDto {
  userId!: string;
  userEmail?: string;
  /** Delivery state (admin only), as on `AdminInvoiceListItemDto`. */
  sentAt?: string | null;
  sentVia?: DocumentDeliveryChannel | null;
  voidDocumentSentAt?: string | null;
  voidDocumentSentVia?: DocumentDeliveryChannel | null;
  canSend?: boolean;
  canSendCreditNote?: boolean;
  /** Cost accounting (admin only): explicit cost center per line, in line order. */
  lineCostCenterIds?: Array<string | null>;
  /** Hold state of a draft created for an accepted offer, as on `AdminInvoiceListItemDto`. */
  offerId?: string | null;
  heldForOffer?: boolean;
  scheduledIssueAt?: string | null;
}
