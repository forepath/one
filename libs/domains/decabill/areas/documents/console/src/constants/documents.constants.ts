import type { DocumentBlockType, DocumentStatus } from '@decabill/documents-api';

/** In the order of the filter. */
export const ADMIN_DOCUMENT_STATUSES: readonly DocumentStatus[] = [
  'draft',
  'in_progress',
  'completing',
  'completed',
  'declined',
  'voided',
  'expired',
];

/** In the order in which the editor offers them. */
export const DOCUMENT_BLOCK_TYPES: readonly DocumentBlockType[] = [
  'text',
  'building_block',
  'page_break',
  'signature',
  'contract_parties',
  'pdf',
];

/** Default page size of the lists. */
export const DOCUMENTS_PAGE_SIZE = 25;

/** Roles of the accounts that sign as employee or as customer. */
export const STAFF_ROLES: readonly string[] = ['admin', 'manager'];
export const CUSTOMER_ROLES: readonly string[] = ['user'];
