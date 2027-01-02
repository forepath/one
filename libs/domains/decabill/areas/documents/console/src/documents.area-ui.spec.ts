import { TestBed } from '@angular/core/testing';
import { provideRouter, type RedirectFunction, type Route, Router, type UrlTree } from '@angular/router';
import {
  DOCUMENT_NOTE_FIELD,
  DOCUMENT_TERMS_SUMMARY,
  LINKED_DOCUMENTS,
  QUICK_SEARCH_OPEN_GUARDS,
} from '@forepath/decabill/frontend/util-contributor-host';
import { provideEffects } from '@ngrx/effects';
import { provideStore, Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';

import { DocumentNoteFieldComponent } from './components/document-note-field/document-note-field.component';
import { DocumentTermsSummaryComponent } from './components/document-terms-summary/document-terms-summary.component';
import { LinkedDocumentsComponent } from './components/linked-documents/linked-documents.component';
import documents, { provideDocuments } from './documents.area-ui';
import { adminDocumentsLegacyTabRedirect } from './guards/legacy-documents-tab.guard';
import { createDocumentsRoutes } from './pages/documents.routes';
import { AdminDocumentBuildingBlocksService } from './services/admin-document-building-blocks.service';
import { AdminDocumentTemplatesService } from './services/admin-document-templates.service';
import { AdminDocumentsService } from './services/admin-documents.service';
import { DocumentSigningService } from './services/document-signing.service';
import { DocumentsService } from './services/documents.service';

describe('documents', () => {
  it('has the key of its backend part', () => {
    expect(documents).toMatchObject({ key: 'documents' });
  });

  it('keeps the names of its state and offers parts for other pages', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideStore(),
        provideEffects(),
        provideDocuments(),
        ...[
          AdminDocumentBuildingBlocksService,
          AdminDocumentTemplatesService,
          AdminDocumentsService,
          DocumentSigningService,
          DocumentsService,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });

    expect(TestBed.inject(LINKED_DOCUMENTS)).toBe(LinkedDocumentsComponent);
    expect(TestBed.inject(DOCUMENT_TERMS_SUMMARY)).toBe(DocumentTermsSummaryComponent);
    expect(TestBed.inject(DOCUMENT_NOTE_FIELD)).toBe(DocumentNoteFieldComponent);
    expect(TestBed.inject(QUICK_SEARCH_OPEN_GUARDS)).toEqual([adminDocumentsLegacyTabRedirect]);
    expect(Object.keys(await firstValueFrom(TestBed.inject(Store))).sort()).toEqual([
      'adminDocumentBlocks',
      'adminDocumentTemplates',
      'adminDocuments',
      'documentSigning',
      'documents',
    ]);
  });
});

describe('createDocumentsRoutes', () => {
  const customer = [() => true];
  const staff = [() => true];
  const routes = createDocumentsRoutes({ customer, staff });
  const pathsOf = (list: Route[], parent = ''): string[] =>
    list.flatMap(({ path, children }) => {
      const full = [parent, path].filter(Boolean).join('/');

      return children ? pathsOf(children, full) : [full];
    });

  it('keeps the addresses of the pages', () => {
    expect(pathsOf(routes)).toEqual([
      'sign/:token',
      'documents',
      'documents/:id',
      'administration/documents',
      'administration/documents/new',
      'administration/documents/templates',
      'administration/documents/building-blocks',
      'administration/documents/templates/:id',
      'administration/documents/building-blocks/:id',
      'administration/documents/:id/sign',
      'administration/documents/:id',
    ]);
  });

  it('guards everything except the links of external signers', () => {
    expect(routes.map(({ path, canActivate }) => [path, canActivate])).toEqual([
      ['sign/:token', undefined],
      ['documents', customer],
      ['administration/documents', staff],
    ]);
  });

  it('opens the dialog for a new document in the list', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const redirect = routes[2].children?.find(({ path }) => path === 'new')?.redirectTo as RedirectFunction;
    const target = TestBed.runInInjectionContext(() => redirect({ queryParams: { templateId: 't' } } as never));

    expect(TestBed.inject(Router).serializeUrl(target as UrlTree)).toBe('/administration/documents?templateId=t&new=1');
  });
});
