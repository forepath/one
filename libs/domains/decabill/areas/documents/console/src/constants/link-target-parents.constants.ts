import type { DocumentLinkType } from '@decabill/documents-api';

/** Link types whose only search endpoint is scoped to a parent object, and that parent's link type. */
export const LINK_TARGET_PARENT_TYPES: Partial<Record<DocumentLinkType, DocumentLinkType>> = {
  project_ticket: 'project',
  supplier_contract: 'supplier_profile',
  customer_reference: 'customer_profile',
};
