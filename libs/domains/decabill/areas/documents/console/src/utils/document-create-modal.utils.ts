import { type AdminDocumentLinkInput, DOCUMENT_LINK_TYPES, type DocumentLinkType } from '@decabill/documents-api';

import { UUID_PATTERN } from '../constants/document-create-modal.constants';

/** A valid link (known type, UUID target) or `null`. */
export function documentCreateLink(
  linkType: string | null | undefined,
  targetId: string | null | undefined,
): AdminDocumentLinkInput | null {
  return linkType &&
    (DOCUMENT_LINK_TYPES as readonly string[]).includes(linkType) &&
    targetId &&
    UUID_PATTERN.test(targetId)
    ? { linkType: linkType as DocumentLinkType, targetId }
    : null;
}
