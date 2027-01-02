import { REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH, type ReferenceDocument } from '@decabill/documents-api';
import { CUSTOMER_REFERENCE_MAX_LENGTH } from '@decabill/profiles-api';
import { TaxCategory } from '@decabill/tax-currency-api';
import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SupplierDocumentSource } from '../constants/supplier-document-source.constants';

export class SupplierInvoiceLineItemDto {
  @IsString({ message: 'Description must be a string' })
  description!: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Quantity must be a number' })
  @Min(0.0001, { message: 'Quantity must be greater than zero' })
  quantity!: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Unit price must be a number' })
  unitPriceNet!: number;

  @IsOptional()
  @IsEnum(TaxCategory, { message: 'Tax category must be standard, reduced, or custom' })
  taxCategory?: TaxCategory;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Tax rate must be a number' })
  @Min(0, { message: 'Tax rate must be zero or greater' })
  taxRate?: number;

  /** Account assignment (account number of the active chart); defaults to the supplier's expense account. */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ledgerAccountNumber?: string | null;

  /** Capitalize as fixed asset (register entry + depreciation) instead of expensing. */
  @IsOptional()
  @IsBoolean()
  capitalizeAsAsset?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  assetUsefulLifeMonths?: number | null;

  /** Stock article bought with this line (booked to inventory; valuation of the putaway). */
  @IsOptional()
  @IsUUID('4')
  inventoryArticleId?: string | null;

  /** Cost accounting: explicit cost center overriding the supplier default (internal). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  costCenterId?: string | null;

  /** Fleet: vehicle the cost belongs to (fuel card, repair, leasing …); its cost center is the line default. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  vehicleId?: string | null;
}

/** Multipart sends lineItems as JSON text; nested @Type alone does not run after @Transform. */
function transformSupplierInvoiceLineItems({ value }: { value: unknown }): unknown {
  let parsed: unknown = value;

  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return value;
    }
  }

  if (!Array.isArray(parsed)) {
    return parsed;
  }

  return plainToInstance(SupplierInvoiceLineItemDto, parsed);
}

export class CreateSupplierInvoiceDto {
  @IsUUID('4', { message: 'Supplier ID must be a valid UUID' })
  supplierId!: string;

  @IsOptional()
  @IsString({ message: 'Contract number must be a string' })
  contractNumber?: string;

  @IsOptional()
  @IsString({ message: 'Invoice number must be a string' })
  @MaxLength(64, { message: 'Invoice number must be at most 64 characters' })
  invoiceNumber?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Issue date must be ISO 8601 date' })
  issueDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Due date must be ISO 8601 date' })
  dueDate?: string;

  @Transform(transformSupplierInvoiceLineItems)
  @IsArray({ message: 'Line items must be an array' })
  @ArrayMinSize(1, { message: 'At least one line item is required' })
  @ValidateNested({ each: true })
  @Type(() => SupplierInvoiceLineItemDto)
  lineItems!: SupplierInvoiceLineItemDto[];

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  /** Our purchase order the supplier invoices against (BT-13 of their invoice). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Order reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Order reference must be at most 64 characters' })
  ourOrderReference?: string | null;

  /** Date of our purchase order (`YYYY-MM-DD`). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Order date must be given as YYYY-MM-DD' })
  ourOrderDate?: string | null;

  /** Buyer reference on the supplier invoice (BT-10, our reference at the supplier). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Buyer reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Buyer reference must be at most 64 characters' })
  buyerReference?: string | null;
}

export class UpdateSupplierInvoiceDto {
  @IsOptional()
  @IsString({ message: 'Contract number must be a string' })
  contractNumber?: string | null;

  @IsOptional()
  @IsString({ message: 'Invoice number must be a string' })
  @MaxLength(64, { message: 'Invoice number must be at most 64 characters' })
  invoiceNumber?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'Issue date must be ISO 8601 date' })
  issueDate?: string | null;

  @IsOptional()
  @IsDateString({}, { message: 'Due date must be ISO 8601 date' })
  dueDate?: string | null;

  @Transform(transformSupplierInvoiceLineItems)
  @IsArray({ message: 'Line items must be an array' })
  @ArrayMinSize(1, { message: 'At least one line item is required' })
  @ValidateNested({ each: true })
  @Type(() => SupplierInvoiceLineItemDto)
  lineItems!: SupplierInvoiceLineItemDto[];

  /** Our purchase order the supplier invoices against (BT-13 of their invoice). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Order reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Order reference must be at most 64 characters' })
  ourOrderReference?: string | null;

  /** Date of our purchase order (`YYYY-MM-DD`). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Order date must be given as YYYY-MM-DD' })
  ourOrderDate?: string | null;

  /** Buyer reference on the supplier invoice (BT-10, our reference at the supplier). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Buyer reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Buyer reference must be at most 64 characters' })
  buyerReference?: string | null;
}

export class IssueSupplierInvoiceDto {
  @IsOptional()
  @IsString({ message: 'Invoice number must be a string' })
  @MaxLength(64, { message: 'Invoice number must be at most 64 characters' })
  invoiceNumber?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Issue date must be ISO 8601 date' })
  issueDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Due date must be ISO 8601 date' })
  dueDate?: string;

  /** Our purchase order the supplier invoices against (BT-13 of their invoice). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Order reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Order reference must be at most 64 characters' })
  ourOrderReference?: string | null;

  /** Date of our purchase order (`YYYY-MM-DD`). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Order date must be given as YYYY-MM-DD' })
  ourOrderDate?: string | null;

  /** Buyer reference on the supplier invoice (BT-10, our reference at the supplier). */
  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsString({ message: 'Buyer reference must be a string' })
  @MaxLength(CUSTOMER_REFERENCE_MAX_LENGTH, { message: 'Buyer reference must be at most 64 characters' })
  buyerReference?: string | null;
}

export class MarkSupplierInvoicePaymentStatusDto {
  @IsOptional()
  @IsString({ message: 'Reason must be a string' })
  reason?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Paid at must be an ISO 8601 datetime' })
  paidAt?: string;

  /** Partial amount (gross); defaults to the full balance due. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Amount must be a number with at most 2 decimals' })
  @IsPositive({ message: 'Amount must be positive' })
  amount?: number;
}

export class SupplierInvoiceLineItemResponseDto {
  id!: string;
  position!: number;
  description!: string;
  quantity!: number;
  unitPriceNet!: number;
  taxCategory!: TaxCategory;
  taxRate!: number;
  lineNet!: number;
  lineTax!: number;
  lineGross!: number;
  ledgerAccountNumber?: string | null;
  capitalizeAsAsset?: boolean;
  assetUsefulLifeMonths?: number | null;
  inventoryArticleId?: string | null;
  costCenterId?: string | null;
  vehicleId?: string | null;
}

export class SupplierInvoiceDetailResponseDto {
  id!: string;
  supplierId!: string;
  supplierNumber?: string;
  supplierName?: string;
  contractId?: string | null;
  contractNumber?: string | null;
  invoiceNumber?: string;
  /** Our purchase order reference (BT-13 of the supplier invoice); null when none. */
  ourOrderReference!: string | null;
  ourOrderDate!: string | null;
  /** Buyer reference on the supplier invoice (BT-10); null when none. */
  buyerReference!: string | null;
  status!: InvoiceStatus;
  currency!: string;
  subtotalNet!: number;
  taxTotal!: number;
  totalGross!: number;
  balanceDue!: number;
  taxMode?: string | null;
  taxCountryCode?: string | null;
  taxNote?: string | null;
  issueDate?: string | null;
  dueDate?: string | null;
  issuedAt?: Date | null;
  voidedAt?: Date | null;
  paidAt?: Date | null;
  documentSource?: SupplierDocumentSource | null;
  hasUploadedDocument!: boolean;
  canDownload!: boolean;
  canPreview!: boolean;
  lineItems!: SupplierInvoiceLineItemResponseDto[];
  /** Supporting documents (delivery note, our purchase order, ...); detail responses only. */
  supportingDocuments?: ReferenceDocument<Date>[];
  createdAt!: Date;
}

export class PaginatedSupplierInvoicesResponseDto {
  items!: SupplierInvoiceDetailResponseDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class SupplierInvoiceParsePreviewLineDto {
  description!: string;
  quantity!: number;
  unitPriceNet!: number;
  taxRate?: number;
  lineNet?: number;
  lineTax?: number;
  lineGross?: number;
}

export class SupplierInvoiceParsePreviewResponseDto {
  /** Supplier's invoice number (BT-1). */
  invoiceNumber?: string | null;
  /** Buyer reference (BT-10). */
  buyerReference?: string | null;
  /** Purchase order reference (BT-13), i.e. our order. */
  orderReference?: string | null;
  /** Contract reference (BT-12). */
  contractReference?: string | null;
  issueDate?: string | null;
  dueDate?: string | null;
  currency?: string | null;
  subtotalNet?: number | null;
  taxTotal?: number | null;
  totalGross?: number | null;
  lineItems!: SupplierInvoiceParsePreviewLineDto[];
  warnings!: string[];
}

export class SupplierExpenseStatisticsResponseDto {
  totalGross!: number;
  invoiceCount!: number;
  openCount!: number;
  openGross!: number;
  paidCount!: number;
  paidGross!: number;
  draftCount!: number;
  /** ISO 4217 code of the amounts (functional currency: gross at the document date, open balances at today's rate). */
  currency!: string;
  /** Amounts left out of the figures (no exchange rate), per original currency. */
  unconverted!: { currency: string; amount: number }[];
  series!: { period: string; totalGross: number }[];
  from!: string;
  to!: string;
  groupBy!: 'day' | 'month';
}

/** Multipart fields next to the uploaded `file`. */
export class UploadReferenceDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH)
  caption?: string;
}
