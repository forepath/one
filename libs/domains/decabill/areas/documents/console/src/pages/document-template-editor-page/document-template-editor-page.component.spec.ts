import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { type DocumentTemplateResponse } from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';
import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';
import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';
import { AdminDocumentTemplatesFacade } from '../../state/admin-document-templates/admin-document-templates.facade';
import { PdfPagesFacade } from '../../state/pdf-pages/pdf-pages.facade';

import { DocumentTemplateEditorPageComponent } from './document-template-editor-page.component';

jest.mock('@milkdown/crepe', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.crepe);
jest.mock('@milkdown/kit/core', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.core);
jest.mock('@milkdown/kit/prose/state', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.state);
jest.mock('@milkdown/kit/prose/view', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.view);
jest.mock('@milkdown/kit/utils', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.utils);
jest.mock('@milkdown/plugin-listener', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.listener);

const template = (patch: Partial<DocumentTemplateResponse> = {}): DocumentTemplateResponse => ({
  id: 't1',
  number: 'TPL-00001',
  name: 'Service agreement',
  description: null,
  languages: ['en'],
  currentVersion: 0,
  currentVersionId: null,
  publishedLanguages: [],
  hasUnpublishedChanges: true,
  createdAt: 'x',
  updatedAt: 'x',
  entryVersion: 'v1',
  archivedAt: null,
  validationErrors: [],
  definition: {
    languages: ['en'],
    title: { en: 'Agreement' },
    roles: [{ key: 'client', label: { en: 'Client' } }],
    blocks: [{ id: 'b1', type: 'text', markdown: { en: 'Hello' } }],
  },
  ...patch,
});

describe('DocumentTemplateEditorPageComponent', () => {
  let facade: Record<string, jest.Mock>;
  let service: { preview: jest.Mock; downloadSpecimen: jest.Mock };
  let selected: BehaviorSubject<DocumentTemplateResponse | null>;
  let saving: BehaviorSubject<boolean>;
  let isAdmin: BehaviorSubject<boolean>;
  let conflict: BehaviorSubject<boolean>;
  let changes: Subject<unknown>;

  function create(initial = template()) {
    conflict = new BehaviorSubject(false);
    changes = new Subject();
    selected = new BehaviorSubject<DocumentTemplateResponse | null>(initial);
    saving = new BehaviorSubject(false);
    isAdmin = new BehaviorSubject(true);
    facade = {
      getSelected$: jest.fn(() => selected),
      getLoadingDetail$: jest.fn(() => of(false)),
      getSaving$: jest.fn(() => saving),
      getPublishing$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getIsConflict$: jest.fn(() => conflict),
      getMutationError$: jest.fn(() => of(null)),
      getVersions$: jest.fn(() => of([])),
      getVersionsLoading$: jest.fn(() => of(false)),
      load: jest.fn(),
      update: jest.fn(),
      publish: jest.fn(),
      loadVersions: jest.fn(),
    };
    service = {
      preview: jest.fn(() => of({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) })),
      downloadSpecimen: jest.fn(() => of(new Blob())),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LiveConnection, useValue: { watch: jest.fn(() => changes) } },
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 't1' })),
            snapshot: { paramMap: convertToParamMap({ id: 't1' }) },
          },
        },
        { provide: AdminDocumentTemplatesFacade, useValue: facade },
        { provide: AdminDocumentTemplatesService, useValue: service },
        { provide: AuthenticationFacade, useValue: { canAccessAdminOnlyAdministration$: isAdmin } },
        {
          provide: AdminDocumentBuildingBlocksService,
          useValue: { list: jest.fn(() => of({ items: [], total: 0 })), get: jest.fn() },
        },
        { provide: AdminDocumentSourcesService, useValue: { upload: jest.fn(), download: jest.fn() } },
        { provide: PdfPagesFacade, useValue: { open: jest.fn(() => new Promise(() => undefined)) } },
      ],
    });

    const fixture = TestBed.createComponent(DocumentTemplateEditorPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('loads the template, seeds the draft and renders the editor with a preview', () => {
    const { component, element } = create();

    expect(facade['load']).toHaveBeenCalledWith('t1');
    expect(component.draft()?.name).toBe('Service agreement');
    expect(component.dirty()).toBe(false);
    expect(service.preview).toHaveBeenCalledWith('t1', 'en');
    expect(element.querySelector('[data-testid="doc-blocks-editor"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="doc-preview"]')).not.toBeNull();
  });

  it('saves the changed draft and marks it saved when the save finished', () => {
    const { component } = create();

    component.patch({ name: 'Agreement 2' });
    component.setTitle('Vertrag');
    expect(component.dirty()).toBe(true);

    component.save();
    expect(facade['update']).toHaveBeenCalledWith(
      't1',
      {
        name: 'Agreement 2',
        description: null,
        definition: expect.objectContaining({ title: { en: 'Vertrag' } }),
      },
      'v1',
    );

    saving.next(true);
    saving.next(false);
    expect(component.dirty()).toBe(false);
  });

  it('saves first when the preview is refreshed with changes', () => {
    const { component } = create();

    service.preview.mockClear();
    component.patch({ name: 'Changed' });
    component.refreshPreview();
    expect(facade['update']).toHaveBeenCalled();
    expect(service.preview).not.toHaveBeenCalled();

    saving.next(true);
    saving.next(false);
    expect(service.preview).toHaveBeenCalledWith('t1', 'en');
  });

  it('adds a language as a copy and switches between languages', () => {
    const { fixture, component, element } = create();

    component.setLanguages(['en', 'de']);
    fixture.detectChanges();

    expect(component.draft()?.definition.title).toEqual({ en: 'Agreement', de: 'Agreement' });
    expect(element.querySelector('[data-testid="doc-template-language-tabs"]')).not.toBeNull();

    component.selectLanguage('de');
    expect(component.language()).toBe('de');

    component.setLanguages(['de']);
    expect(component.draft()?.definition.languages).toEqual(['de']);
    component.setLanguages([]);
    expect(component.draft()?.definition.languages).toEqual(['de']);
  });

  it('publishes for admins when saved and valid; managers get no publish button', () => {
    const { fixture, component, element } = create();

    expect(component.canPublish()).toBe(true);
    component.publish();
    expect(facade['publish']).toHaveBeenCalledWith('t1');

    isAdmin.next(false);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-template-publish"]')).toBeNull();
  });

  it('blocks publishing while the draft has problems', () => {
    const { fixture, component, element } = create(template({ validationErrors: ['Role client has no field'] }));

    fixture.detectChanges();
    expect(component.canPublish()).toBe(false);
    expect(element.querySelector('[data-testid="doc-template-validation"]')?.textContent).toContain(
      'Role client has no field',
    );
  });

  it('keeps the input when somebody else has changed the same, and lets the person compare', () => {
    const { fixture, component, element } = create(template());

    component.patch({ name: 'Mine' });
    changes.next(null);
    expect(facade['load']).toHaveBeenLastCalledWith('t1');

    selected.next(template({ entryVersion: 'v2', name: 'Theirs' }));
    fixture.detectChanges();
    expect(component.draft()?.name).toBe('Mine');
    expect(element.querySelector('[data-testid="doc-changed-elsewhere"]')).not.toBeNull();

    component.save();
    expect(facade['update'].mock.calls[0][2]).toBe('v1');
    conflict.next(true);
    saving.next(true);
    saving.next(false);
    fixture.detectChanges();
    expect(component.dirty()).toBe(true);
    expect(document.body.querySelector('[data-testid="conflict-rows"]')?.textContent).toMatch(
      /Name[\s\S]*Mine[\s\S]*Theirs/,
    );

    component.comparison.applyMine();
    component.save();
    expect(component.draft()?.name).toBe('Mine');
    expect(facade['update'].mock.calls[1][2]).toBe('v2');
  });
});
