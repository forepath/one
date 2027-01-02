import { IsIn } from 'class-validator';

import { INVOICE_DOCUMENT_VARIANTS, type InvoiceDocumentVariant } from '../constants/invoice-documents.constants';

export class PrintInvoiceDocumentDto {
  @IsIn(INVOICE_DOCUMENT_VARIANTS)
  variant!: InvoiceDocumentVariant;
}
