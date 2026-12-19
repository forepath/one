/**
 * Logical file groups under `{FILE_STORAGE_ROOT}/{segment}/`.
 * Segments are fixed; call sites must not invent free-form scope strings.
 */
export const FileStorageScope = {
  customerInvoices: 'customerInvoices',
  customerOffers: 'customerOffers',
  customerEffortReports: 'customerEffortReports',
  customerDunning: 'customerDunning',
  customerCollections: 'customerCollections',
  supplierInvoices: 'supplierInvoices',
  datevExports: 'datevExports',
  projectTicketAttachments: 'projectTicketAttachments',
  agenstraAttachments: 'agenstraAttachments',
  inventoryDocuments: 'inventoryDocuments',
  /** Shop pictures of inventory articles (customer-visible once the article is in the shop). */
  inventoryImages: 'inventoryImages',
  accountingImports: 'accountingImports',
  accountingReceipts: 'accountingReceipts',
  /** Accounting exports produced through the spooler (journal / trial balance CSV, GDPdU, FEC, SAF-T, XAF, VAT returns). */
  accountingExports: 'accountingExports',
  /** Cost accounting exports produced through the spooler (cost center journal CSV). */
  costCenterExports: 'costCenterExports',
  /** Fleet photos and documents (accident photos, fuel receipts, workshop reports, vehicle papers). */
  vehicleDocuments: 'vehicleDocuments',
  /** Generated fleet documents produced through the spooler (logbooks, accident reports). */
  vehicleReports: 'vehicleReports',
  /** Customer reference documents (signed purchase orders, order e-documents) and supplier supporting documents. */
  referenceDocuments: 'referenceDocuments',
  /** Uploaded source PDFs of signable documents and templates. */
  documentSources: 'documentSources',
  /** Published template versions: specimen PDF and definition JSON per language. */
  documentTemplates: 'documentTemplates',
  /** Signable documents: content PDF everyone signs and the final signed PDF with protocol pages. */
  documentsSigned: 'documentsSigned',
  /** Scans of documents signed on paper. */
  documentPaperScans: 'documentPaperScans',
  /** Signature and initials images of signers (drawn, typed, uploaded or cropped from a scan). */
  documentSignatureImages: 'documentSignatureImages',
} as const;

export type FileStorageScope = (typeof FileStorageScope)[keyof typeof FileStorageScope];

/** Directory segment under `FILE_STORAGE_ROOT` for each scope (may be nested). */
export const FILE_STORAGE_SCOPE_SEGMENTS: Readonly<Record<FileStorageScope, string>> = {
  [FileStorageScope.customerInvoices]: 'customer/invoices',
  [FileStorageScope.customerOffers]: 'customer/offers',
  /** Effort reports (work and travel) of project invoices; before 2026-12 `customer/timesheets`. */
  [FileStorageScope.customerEffortReports]: 'customer/effort-reports',
  [FileStorageScope.customerDunning]: 'customer/dunning',
  [FileStorageScope.customerCollections]: 'customer/collections',
  [FileStorageScope.supplierInvoices]: 'supplier/invoices',
  [FileStorageScope.datevExports]: 'export/datev',
  [FileStorageScope.projectTicketAttachments]: 'project/tickets/attachments',
  [FileStorageScope.agenstraAttachments]: 'agenstra/attachments',
  [FileStorageScope.inventoryDocuments]: 'inventory/documents',
  [FileStorageScope.inventoryImages]: 'inventory/images',
  [FileStorageScope.accountingImports]: 'accounting/imports',
  [FileStorageScope.accountingReceipts]: 'accounting/receipts',
  [FileStorageScope.accountingExports]: 'export/accounting',
  [FileStorageScope.costCenterExports]: 'export/cost-centers',
  [FileStorageScope.vehicleDocuments]: 'vehicles/documents',
  [FileStorageScope.vehicleReports]: 'vehicles/reports',
  [FileStorageScope.referenceDocuments]: 'reference/documents',
  [FileStorageScope.documentSources]: 'documents/sources',
  [FileStorageScope.documentTemplates]: 'documents/templates',
  [FileStorageScope.documentsSigned]: 'documents/signed',
  [FileStorageScope.documentPaperScans]: 'documents/paper',
  [FileStorageScope.documentSignatureImages]: 'documents/signatures',
};

export const FILE_STORAGE_SCOPES: readonly FileStorageScope[] = [
  FileStorageScope.customerInvoices,
  FileStorageScope.customerOffers,
  FileStorageScope.customerEffortReports,
  FileStorageScope.customerDunning,
  FileStorageScope.customerCollections,
  FileStorageScope.supplierInvoices,
  FileStorageScope.datevExports,
  FileStorageScope.projectTicketAttachments,
  FileStorageScope.agenstraAttachments,
  FileStorageScope.inventoryDocuments,
  FileStorageScope.inventoryImages,
  FileStorageScope.accountingImports,
  FileStorageScope.accountingReceipts,
  FileStorageScope.accountingExports,
  FileStorageScope.costCenterExports,
  FileStorageScope.vehicleDocuments,
  FileStorageScope.vehicleReports,
  FileStorageScope.referenceDocuments,
  FileStorageScope.documentSources,
  FileStorageScope.documentTemplates,
  FileStorageScope.documentsSigned,
  FileStorageScope.documentPaperScans,
  FileStorageScope.documentSignatureImages,
];

/**
 * Pre-layout-split segments (dual-read + layout migrator sources).
 * Relative keys under these roots match historical Decabill storage.
 */
export const FILE_STORAGE_PREVIOUS_SCOPE_SEGMENTS = {
  invoices: 'invoices',
  supplierInvoices: 'supplier-invoices',
  datevExports: 'datev-exports',
  /** Project effort reports before the rename to `customer/effort-reports`. */
  customerEffortReports: 'customer/timesheets',
} as const;
