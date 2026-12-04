/** Shared values of spooled downloads (kept free of service imports so DTOs and controllers stay light). */

/** Accounting exports that always cover the whole entity (the sync route enforces `viewTenantId=all` the same way). */
export const STATUTORY_ACCOUNTING_EXPORTS: readonly string[] = ['gdpdu', 'fec', 'saft', 'xaf'];
export const ACCOUNTING_EXPORT_KINDS = ['journal_csv', 'trial_balance_csv', 'gdpdu', 'fec', 'saft', 'xaf'] as const;
export type InvoiceDocumentVariant = 'invoice' | 'void' | 'effort_report' | 'einvoice';
export const INVOICE_DOCUMENT_VARIANTS: readonly InvoiceDocumentVariant[] = [
  'invoice',
  'void',
  'effort_report',
  'einvoice',
];
