import {
  FILE_STORAGE_SCOPE_SEGMENTS,
  FileStorageScope,
  type FileStorageScope as FileStorageScopeType,
} from '@forepath/shared/backend/util-file-storage';

/** Max files included in a single archive download. */
export const ADMIN_FILE_MANAGER_MAX_ARCHIVE_ENTRIES = 500;

/** Max total uncompressed bytes for a single archive download (~100 MiB). */
export const ADMIN_FILE_MANAGER_MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;

/** Kind of file by its folder, such as `customer/invoices`. */
export const FILE_SCOPES_BY_SEGMENT: Readonly<Record<string, FileStorageScopeType>> = {
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.customerInvoices]]: FileStorageScope.customerInvoices,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.customerOffers]]: FileStorageScope.customerOffers,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.customerEffortReports]]: FileStorageScope.customerEffortReports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.customerDunning]]: FileStorageScope.customerDunning,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.customerCollections]]: FileStorageScope.customerCollections,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.supplierInvoices]]: FileStorageScope.supplierInvoices,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.datevExports]]: FileStorageScope.datevExports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.projectTicketAttachments]]: FileStorageScope.projectTicketAttachments,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.inventoryDocuments]]: FileStorageScope.inventoryDocuments,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.inventoryImages]]: FileStorageScope.inventoryImages,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.accountingImports]]: FileStorageScope.accountingImports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.accountingReceipts]]: FileStorageScope.accountingReceipts,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.accountingExports]]: FileStorageScope.accountingExports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.costCenterExports]]: FileStorageScope.costCenterExports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.vehicleDocuments]]: FileStorageScope.vehicleDocuments,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.vehicleReports]]: FileStorageScope.vehicleReports,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.referenceDocuments]]: FileStorageScope.referenceDocuments,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.documentSources]]: FileStorageScope.documentSources,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.documentTemplates]]: FileStorageScope.documentTemplates,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.documentsSigned]]: FileStorageScope.documentsSigned,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.documentPaperScans]]: FileStorageScope.documentPaperScans,
  [FILE_STORAGE_SCOPE_SEGMENTS[FileStorageScope.documentSignatureImages]]: FileStorageScope.documentSignatureImages,
};

/** Top-level virtual folders matching the disk narrative. */
export const ADMIN_FILE_MANAGER_ROOT_FOLDERS = [
  'customer',
  'supplier',
  'export',
  'project',
  'inventory',
  'accounting',
  'vehicles',
  'reference',
  'documents',
] as const;

/**
 * Fixed structural children under a path (tenant-relative).
 * Does not invent dynamic content folders (DATEV year/month, invoice subscription keys, …).
 */
export const ADMIN_FILE_MANAGER_STRUCTURAL_CHILDREN: Readonly<Record<string, readonly string[]>> = {
  '': ADMIN_FILE_MANAGER_ROOT_FOLDERS,
  customer: ['invoices', 'offers', 'effort-reports', 'dunning', 'collections'],
  supplier: ['invoices'],
  export: ['datev', 'accounting', 'cost-centers'],
  project: ['tickets'],
  'project/tickets': ['attachments'],
  inventory: ['documents'],
  accounting: ['imports', 'receipts'],
  vehicles: ['documents', 'reports'],
  reference: ['documents'],
  documents: ['sources', 'templates', 'signed', 'paper', 'signatures'],
  // Movement documents by type (storage keys `{type folder}/{year}/{number}.pdf`).
  'inventory/documents': ['putaways', 'transfers', 'withdrawals', 'lendings', 'lending-returns'],
};

/** Folder for files that belong to all tenants together. */
export const UNIFIED_FILES_FOLDER = '_unified';

/** Files that are listed from the register, because every one of them is registered. Other areas list the rest. */
export const REGISTERED_FILE_SCOPES: readonly FileStorageScopeType[] = [
  FileStorageScope.customerDunning,
  FileStorageScope.customerCollections,
  FileStorageScope.accountingExports,
  FileStorageScope.costCenterExports,
  FileStorageScope.vehicleDocuments,
  FileStorageScope.vehicleReports,
  FileStorageScope.inventoryImages,
  FileStorageScope.referenceDocuments,
  FileStorageScope.documentSources,
  FileStorageScope.documentTemplates,
  FileStorageScope.documentsSigned,
  FileStorageScope.documentPaperScans,
  FileStorageScope.documentSignatureImages,
  FileStorageScope.accountingReceipts,
];
