/** What a job creates or sends. The values are stored with the jobs, so they never change. */
export const SpoolJobKind = {
  /** Sends a document to the customer, by email or as a letter. */
  DOCUMENT_SEND: 'document.send',
  INVENTORY_LABELS: 'print.inventory_labels',
  /** Document of a putaway, transfer, withdrawal or lending. */
  INVENTORY_MOVEMENT: 'print.inventory_movement',
  PROJECT_EFFORT_REPORT: 'print.project_effort_report',
  /** Invoice, credit note, effort report or e-invoice. */
  INVOICE_DOCUMENT: 'print.invoice_document',
  DUNNING_NOTICE: 'print.dunning_notice',
  /** Case file for a collection agency, as PDF or data. */
  COLLECTION_CASE_FILE: 'print.collection_case_file',
  /** Offer or its order confirmation. */
  OFFER_DOCUMENT: 'print.offer_document',
  SUPPLIER_INVOICE_DOCUMENT: 'print.supplier_invoice_document',
  DATEV_EXPORT_DOWNLOAD: 'export.datev_download',
  ACCOUNTING_EXPORT: 'export.accounting',
  ACCOUNTING_VAT_RETURN: 'export.accounting_vat_return',
  ACCOUNTING_RECEIPT: 'print.accounting_receipt',
  /** The statement file that a bank import was made from. */
  ACCOUNTING_IMPORT_FILE: 'print.accounting_import_file',
  COST_CENTER_JOURNAL: 'export.cost_center_journal',
  VEHICLE_LOGBOOK: 'print.vehicle_logbook',
  VEHICLE_ACCIDENT_REPORT: 'print.vehicle_accident_report',
  VEHICLE_ATTACHMENT: 'print.vehicle_attachment',
  /** Signed PDF of a document, or the PDF before anybody signed. */
  SIGNED_DOCUMENT: 'print.signed_document',
} as const;

export type SpoolJobKind = (typeof SpoolJobKind)[keyof typeof SpoolJobKind];

export const SPOOL_JOB_KINDS: readonly SpoolJobKind[] = Object.values(SpoolJobKind);

export const SpoolJobStatus = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
} as const;

export type SpoolJobStatus = (typeof SpoolJobStatus)[keyof typeof SpoolJobStatus];

export const SPOOL_JOB_STATUSES: readonly SpoolJobStatus[] = Object.values(SpoolJobStatus);

/** Where the result of a job goes. */
export const SpoolOutputTarget = {
  /** The file is kept for a while, so that it can be downloaded. */
  DOWNLOAD: 'download',
  EMAIL: 'email',
  POSTAL: 'postal',
} as const;

export type SpoolOutputTarget = (typeof SpoolOutputTarget)[keyof typeof SpoolOutputTarget];

/** Name of the jobs for live updates. */
export const SPOOL_JOBS_AREA = 'spool-jobs';
