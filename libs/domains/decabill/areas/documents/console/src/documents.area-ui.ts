import { type EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import {
  defineDecabillAreaUi,
  DOCUMENT_NOTE_FIELD,
  DOCUMENT_NOTE_SUMMARY,
  DOCUMENT_TERMS_FIELDS,
  DOCUMENT_TERMS_SUMMARY,
  LINKED_DOCUMENTS,
  navigationUi,
  QUICK_SEARCH_OPEN_GUARDS,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { DocumentNoteFieldComponent } from './components/document-note-field/document-note-field.component';
import { DocumentNoteSummaryComponent } from './components/document-note-summary/document-note-summary.component';
import { DocumentTermsFieldsComponent } from './components/document-terms-fields/document-terms-fields.component';
import { DocumentTermsSummaryComponent } from './components/document-terms-summary/document-terms-summary.component';
import { LinkedDocumentsComponent } from './components/linked-documents/linked-documents.component';
import { adminDocumentsLegacyTabRedirect } from './guards/legacy-documents-tab.guard';
import { documentsNavigation } from './labels/documents-navigation.labels';
import { DOCUMENTS_SETTING_LABELS } from './labels/documents-settings.labels';
import { documentsNotices } from './labels/documents.notices';
import { documentsQuickSearch } from './labels/documents.quick-search';
import * as adminDocumentBlocksEffects from './state/admin-document-blocks/admin-document-blocks.effects';
import { AdminDocumentBlocksFacade } from './state/admin-document-blocks/admin-document-blocks.facade';
import {
  ADMIN_DOCUMENT_BLOCKS_STATE,
  adminDocumentBlocksReducer,
} from './state/admin-document-blocks/admin-document-blocks.reducer';
import * as adminDocumentTemplatesEffects from './state/admin-document-templates/admin-document-templates.effects';
import { AdminDocumentTemplatesFacade } from './state/admin-document-templates/admin-document-templates.facade';
import {
  ADMIN_DOCUMENT_TEMPLATES_STATE,
  adminDocumentTemplatesReducer,
} from './state/admin-document-templates/admin-document-templates.reducer';
import * as adminDocumentsEffects from './state/admin-documents/admin-documents.effects';
import { AdminDocumentsFacade } from './state/admin-documents/admin-documents.facade';
import { ADMIN_DOCUMENTS_STATE, adminDocumentsReducer } from './state/admin-documents/admin-documents.reducer';
import * as documentSigningEffects from './state/document-signing/document-signing.effects';
import { DocumentSigningFacade } from './state/document-signing/document-signing.facade';
import { DOCUMENT_SIGNING_STATE, documentSigningReducer } from './state/document-signing/document-signing.reducer';
import * as documentsEffects from './state/documents/documents.effects';
import { DocumentsFacade } from './state/documents/documents.facade';
import { DOCUMENTS_STATE, documentsReducer } from './state/documents/documents.reducer';

/** Documents with electronic signatures, their templates and the terms of invoices and offers. */
export default defineDecabillAreaUi({
  key: 'documents',
  displayName: () => $localize`:@@documents-name:Documents`,
  labels: { settings: DOCUMENTS_SETTING_LABELS },
  notices: documentsNotices,
  quickSearch: documentsQuickSearch,
  contributes: [navigationUi(documentsNavigation)],
});

/**
 * The state of all pages and what pages of other areas show. Registered once: three pages share the signing, and
 * effects of a route would run twice after visiting two of them.
 */
export function provideDocuments(): EnvironmentProviders {
  return makeEnvironmentProviders([
    AdminDocumentBlocksFacade,
    AdminDocumentTemplatesFacade,
    AdminDocumentsFacade,
    DocumentSigningFacade,
    DocumentsFacade,
    provideState(ADMIN_DOCUMENT_BLOCKS_STATE, adminDocumentBlocksReducer),
    provideState(ADMIN_DOCUMENT_TEMPLATES_STATE, adminDocumentTemplatesReducer),
    provideState(ADMIN_DOCUMENTS_STATE, adminDocumentsReducer),
    provideState(DOCUMENT_SIGNING_STATE, documentSigningReducer),
    provideState(DOCUMENTS_STATE, documentsReducer),
    provideEffects(
      { ...adminDocumentBlocksEffects },
      { ...adminDocumentTemplatesEffects },
      { ...adminDocumentsEffects },
      { ...documentSigningEffects },
      { ...documentsEffects },
    ),
    { provide: QUICK_SEARCH_OPEN_GUARDS, useValue: adminDocumentsLegacyTabRedirect, multi: true },
    { provide: LINKED_DOCUMENTS, useValue: LinkedDocumentsComponent },
    { provide: DOCUMENT_TERMS_FIELDS, useValue: DocumentTermsFieldsComponent },
    { provide: DOCUMENT_TERMS_SUMMARY, useValue: DocumentTermsSummaryComponent },
    { provide: DOCUMENT_NOTE_FIELD, useValue: DocumentNoteFieldComponent },
    { provide: DOCUMENT_NOTE_SUMMARY, useValue: DocumentNoteSummaryComponent },
  ]);
}
