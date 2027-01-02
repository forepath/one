import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type { DocumentsApi, DocumentTermsApi, ReferenceDocumentsApi } from './documents.api';

export const DOCUMENTS_API = areaApi<DocumentsApi>('documents');
/** On the server, inject it as `ReferenceDocumentsApi<Buffer, EntityManager>`. */
export const REFERENCE_DOCUMENTS = areaApi<ReferenceDocumentsApi>('documents', 1, 'reference-documents');
export const DOCUMENT_TERMS = areaApi<DocumentTermsApi>('documents', 1, 'terms');

export type { DocumentRecord, DocumentsApi, DocumentTermsApi, ReferenceDocumentsApi } from './documents.api';
export * from './constants/document-sources.tokens';
export * from './constants/document-note.constants';
export * from './constants/document-terms.constants';
export * from './constants/document-variables.constants';
export * from './constants/documents.constants';
export * from './constants/reference-documents.constants';
export * from './types/customer-documents.types';
export * from './types/document-authoring.types';
export * from './types/document-context.types';
export * from './types/document-definition.types';
export * from './types/document-records.types';
export * from './types/document-signing.types';
export * from './types/document-terms-form.types';
export * from './types/document-terms.types';
export * from './types/documents.types';
export * from './types/reference-documents.types';
export * from './utils/document-note-form.utils';
export * from './utils/document-note.utils';
export * from './utils/document-terms-form.utils';
export * from './utils/document-terms.utils';
export * from './utils/document-values.utils';
export * from './utils/reference-document-type.utils';
