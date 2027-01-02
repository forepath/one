import type { DocumentLinkType } from '@decabill/documents-api';
import type { LinkTargetOption } from '@forepath/decabill/frontend/util-contributor-host';

/** The parent id a child search takes: the account for customer references, else the object id. */
export function linkTargetParentId(type: DocumentLinkType, parent: LinkTargetOption | null): string | null {
  return type === 'customer_reference' ? (parent?.userId ?? null) : (parent?.id ?? null);
}
