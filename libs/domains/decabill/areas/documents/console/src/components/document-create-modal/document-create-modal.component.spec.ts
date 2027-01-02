import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';
import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';
import { AdminDocumentsFacade } from '../../state/admin-documents/admin-documents.facade';
import { documentCreateLink } from '../../utils/document-create-modal.utils';

import { DocumentCreateModalComponent } from './document-create-modal.component';

const OFFER_ID = '11111111-1111-4111-8111-111111111111';
const TEMPLATE_ID = '22222222-2222-4222-8222-222222222222';

describe('DocumentCreateModalComponent', () => {
  let facade: Record<string, jest.Mock>;
  let templates: Record<string, jest.Mock>;
  let sources: Record<string, jest.Mock>;
  let lastCreated: BehaviorSubject<string | null>;

  function create(inputs: Record<string, string> = {}) {
    lastCreated = new BehaviorSubject<string | null>(null);
    facade = {
      getCreating$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => of(null)),
      getLastCreatedId$: jest.fn(() => lastCreated),
      create: jest.fn(),
    };
    templates = {
      list: jest.fn(() =>
        of({
          items: [
            { id: TEMPLATE_ID, name: 'NDA', number: 'TPL-00001', currentVersion: 2, archivedAt: null },
            { id: 'draft', name: 'Draft', number: 'TPL-00002', currentVersion: 0, archivedAt: null },
          ],
          total: 2,
        }),
      ),
      listVersions: jest.fn(() =>
        of([
          { id: 'v1', version: 1, languages: ['en'] },
          { id: 'v2', version: 2, languages: ['en', 'de'] },
        ]),
      ),
    };
    sources = { upload: jest.fn(() => of({ storedFileId: 's1', pageCount: 3, fileName: 'Contract.pdf' })) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminDocumentsFacade, useValue: facade },
        { provide: AdminDocumentTemplatesService, useValue: templates },
        { provide: AdminDocumentSourcesService, useValue: sources },
      ],
    });

    const fixture = TestBed.createComponent(DocumentCreateModalComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance };
  }

  function body(): HTMLElement {
    return document.body;
  }

  afterEach(() => document.querySelectorAll('framework-document-create-modal, fpc-modal').forEach((el) => el.remove()));

  it('groups the form into titled cards and creates a blank document linked to the object', () => {
    const { component } = create({ linkType: 'offer', targetId: OFFER_ID });

    expect(body().querySelector('[data-testid="doc-create-source-card"]')).not.toBeNull();
    expect(body().querySelector('[data-testid="doc-create-document-card"]')).not.toBeNull();
    expect(body().querySelector('[data-testid="doc-create-link"]')).not.toBeNull();
    expect(body().querySelector('[data-testid="doc-create-template-card"]')).toBeNull();
    component.title.set(' Agreement ');
    component.submit();

    expect(facade['create']).toHaveBeenCalledWith({
      title: 'Agreement',
      links: [{ linkType: 'offer', targetId: OFFER_ID }],
    });
  });

  it('ignores invalid link parameters', () => {
    const { component } = create({ linkType: 'nonsense', targetId: 'x' });

    expect(component.link()).toBeNull();
    expect(documentCreateLink('offer', 'not-a-uuid')).toBeNull();
    expect(documentCreateLink('offer', OFFER_ID)).toEqual({ linkType: 'offer', targetId: OFFER_ID });
  });

  it('starts from the newest published version of a template in one of its languages', () => {
    const { fixture, component } = create({ templateId: TEMPLATE_ID });

    fixture.detectChanges();
    expect(component.source()).toBe('template');
    expect(component.templateOptions().map((option) => option.id)).toEqual([TEMPLATE_ID]);
    expect(component.versionId()).toBe('v2');
    expect(component.language()).toBe('en');
    expect(body().querySelector('[data-testid="doc-create-template-card"]')).not.toBeNull();

    component.language.set('de');
    component.submit();

    expect(facade['create']).toHaveBeenCalledWith({ language: 'de', templateVersionId: 'v2' });
  });

  it('uploads a PDF and creates the document from it', () => {
    const { component } = create();

    component.selectSource('upload');
    expect(component.canCreate()).toBe(false);
    component.uploadFile(new File(['%PDF'], 'Contract.pdf', { type: 'application/pdf' }));
    expect(component.title()).toBe('Contract');
    component.submit();

    expect(facade['create']).toHaveBeenCalledWith({ title: 'Contract', sourceStoredFileId: 's1' });
  });

  it('resets the form when it opens again', () => {
    const { fixture, component } = create();

    component.title.set('Old');
    component.selectSource('upload');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect(component.title()).toBe('');
    expect(component.source()).toBe('blank');
    expect(templates['list']).toHaveBeenCalledTimes(1);
  });

  it('closes and opens the created document', () => {
    const { component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const created = jest.fn();

    component.created.subscribe(created);
    lastCreated.next('d9');

    expect(created).toHaveBeenCalledWith('d9');
    expect(component.open()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/administration/documents', 'd9']);
  });

  it('does not navigate for documents created elsewhere while closed', () => {
    const { fixture, component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.open.set(false);
    fixture.detectChanges();
    lastCreated.next('d9');

    expect(navigate).not.toHaveBeenCalled();
  });
});
