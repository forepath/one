import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { INVOICE_DOCUMENT_VARIANTS, type InvoiceDocumentVariant } from './spool-download.constants';

/** Which document of an invoice to spool. */
export class InvoiceDocumentSpoolDto {
  @IsIn(INVOICE_DOCUMENT_VARIANTS)
  variant!: InvoiceDocumentVariant;
}

export class CollectionCaseFileSpoolDto {
  @IsOptional()
  @IsIn(['pdf', 'json'])
  kind?: 'pdf' | 'json';
}

/** Viewed tenant of a spooled download (another tenant needs global views). */
export class SpoolViewTenantDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}
