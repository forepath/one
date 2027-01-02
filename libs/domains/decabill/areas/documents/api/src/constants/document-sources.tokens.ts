import { areaToken, extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { DocumentDeliveryApi } from '../types/document-context.types';
import type { DocumentRecordsApi, DocumentRecordSource } from '../types/document-records.types';
import type { ReferenceDocumentOwnersApi, ReferenceDocumentOwnerSource } from '../types/reference-documents.types';

/** For areas whose records documents can be linked to: `contributes: [DOCUMENT_RECORDS(VehiclesOfDocuments)]`. */
export const DOCUMENT_RECORDS = extensionPoint<DocumentRecordSource>('documents', 'records');
/** For areas whose records have files of their own, such as the signed order of a reference. */
export const REFERENCE_DOCUMENT_OWNERS = extensionPoint<ReferenceDocumentOwnerSource>('documents', 'reference-owners');

/** The same from the application, for everything that is not an area yet. */
export const DOCUMENT_RECORD_SOURCES = areaToken<DocumentRecordsApi>('documents', 'record-sources');
export const REFERENCE_OWNER_SOURCES = areaToken<ReferenceDocumentOwnersApi>('documents', 'reference-owner-sources');

/** Optional: without it, completed documents only go out by email. */
export const DOCUMENT_DELIVERY = areaToken<DocumentDeliveryApi>('documents', 'delivery');
