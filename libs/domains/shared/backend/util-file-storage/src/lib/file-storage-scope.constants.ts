/**
 * Logical file groups under `{FILE_STORAGE_ROOT}/{segment}/`.
 * Segments are fixed; call sites must not invent free-form scope strings.
 */
export const FileStorageScope = {
  customerInvoices: 'customerInvoices',
  customerOffers: 'customerOffers',
  customerTimesheets: 'customerTimesheets',
  customerDunning: 'customerDunning',
  customerCollections: 'customerCollections',
  supplierInvoices: 'supplierInvoices',
  datevExports: 'datevExports',
  projectTicketAttachments: 'projectTicketAttachments',
  agenstraAttachments: 'agenstraAttachments',
  inventoryDocuments: 'inventoryDocuments',
  accountingImports: 'accountingImports',
  accountingReceipts: 'accountingReceipts',
  /** Accounting exports produced through the spooler (journal / trial balance CSV, GDPdU, FEC, SAF-T, XAF, VAT returns). */
  accountingExports: 'accountingExports',
  /** Cost accounting exports produced through the spooler (cost center journal CSV). */
  costCenterExports: 'costCenterExports',
} as const;

export type FileStorageScope = (typeof FileStorageScope)[keyof typeof FileStorageScope];

/** Directory segment under `FILE_STORAGE_ROOT` for each scope (may be nested). */
export const FILE_STORAGE_SCOPE_SEGMENTS: Readonly<Record<FileStorageScope, string>> = {
  [FileStorageScope.customerInvoices]: 'customer/invoices',
  [FileStorageScope.customerOffers]: 'customer/offers',
  [FileStorageScope.customerTimesheets]: 'customer/timesheets',
  [FileStorageScope.customerDunning]: 'customer/dunning',
  [FileStorageScope.customerCollections]: 'customer/collections',
  [FileStorageScope.supplierInvoices]: 'supplier/invoices',
  [FileStorageScope.datevExports]: 'export/datev',
  [FileStorageScope.projectTicketAttachments]: 'project/tickets/attachments',
  [FileStorageScope.agenstraAttachments]: 'agenstra/attachments',
  [FileStorageScope.inventoryDocuments]: 'inventory/documents',
  [FileStorageScope.accountingImports]: 'accounting/imports',
  [FileStorageScope.accountingReceipts]: 'accounting/receipts',
  [FileStorageScope.accountingExports]: 'export/accounting',
  [FileStorageScope.costCenterExports]: 'export/cost-centers',
};

export const FILE_STORAGE_SCOPES: readonly FileStorageScope[] = [
  FileStorageScope.customerInvoices,
  FileStorageScope.customerOffers,
  FileStorageScope.customerTimesheets,
  FileStorageScope.customerDunning,
  FileStorageScope.customerCollections,
  FileStorageScope.supplierInvoices,
  FileStorageScope.datevExports,
  FileStorageScope.projectTicketAttachments,
  FileStorageScope.agenstraAttachments,
  FileStorageScope.inventoryDocuments,
  FileStorageScope.accountingImports,
  FileStorageScope.accountingReceipts,
  FileStorageScope.accountingExports,
  FileStorageScope.costCenterExports,
];

/**
 * Pre-layout-split segments (dual-read + layout migrator sources).
 * Relative keys under these roots match historical Decabill storage.
 */
export const FILE_STORAGE_PREVIOUS_SCOPE_SEGMENTS = {
  invoices: 'invoices',
  supplierInvoices: 'supplier-invoices',
  datevExports: 'datev-exports',
} as const;
