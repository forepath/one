import type { AdminDocumentDetail, DocumentLinkType, DocumentStatus } from '@decabill/documents-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

import type { DocumentEventEntity } from '../entities/document-event.entity';
import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';

/** Filter of the list. `linkType` and `targetId` belong together. */
export interface DocumentListQuery {
  limit: number;
  offset: number;
  status?: DocumentStatus;
  search?: string;
  linkType?: DocumentLinkType;
  targetId?: string;
}

/** A link with the name of its target, or null when that is gone. */
export type DocumentLinkWithLabel = DocumentLinkEntity & { label: string | null };

/** Everything around a document that its detail page shows. */
export interface AdminDocumentRows {
  language: OutputLanguage;
  parties: DocumentPartyEntity[];
  links: DocumentLinkWithLabel[];
  fields: DocumentFieldEntity[];
  events: DocumentEventEntity[];
  signatures: DocumentSignatureEntity[];
  sendProblems: string[];
  buildingBlocks: AdminDocumentDetail['buildingBlocks'];
}
