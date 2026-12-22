import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import {
  AdminDocumentBlocksFacade,
  type DocumentBuildingBlockResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { BehaviorSubject, of } from 'rxjs';

import { DocumentBuildingBlockEditorPageComponent } from './document-building-block-editor-page.component';

jest.mock('../../editor/markdown-token-editor/markdown-token-editor.component', () => {
  const { Component, EventEmitter, Input, Output } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-document-markdown-editor', standalone: true, template: '' })
  class DocumentMarkdownEditorComponent {
    @Input() markdown = '';
    @Input() disabled = false;
    @Input() roles: unknown[] = [];
    @Input() ariaLabel: string | null = null;
    @Output() markdownChange = new EventEmitter<string>();
    readonly insert = jest.fn();
  }

  return { DocumentMarkdownEditorComponent };
});

const block = (patch: Partial<DocumentBuildingBlockResponse> = {}): DocumentBuildingBlockResponse => ({
  id: 'b1',
  number: 'BLK-00001',
  name: 'NDA clause',
  category: null,
  locked: true,
  languages: ['en'],
  currentVersion: 1,
  currentVersionId: 'v1',
  hasUnpublishedChanges: false,
  createdAt: 'x',
  updatedAt: 'x',
  archivedAt: null,
  validationErrors: [],
  publishedContent: null,
  content: {
    languages: ['en'],
    title: { en: 'Confidentiality' },
    markdown: { en: 'Signed [[signature:a:s1]]' },
    roles: [{ key: 'a', label: { en: 'Party A' } }],
  },
  ...patch,
});

describe('DocumentBuildingBlockEditorPageComponent', () => {
  let facade: Record<string, jest.Mock>;
  let saving: BehaviorSubject<boolean>;
  let isAdmin: BehaviorSubject<boolean>;

  function create(initial = block()) {
    saving = new BehaviorSubject(false);
    isAdmin = new BehaviorSubject(true);
    facade = {
      getSelected$: jest.fn(() => of(initial)),
      getLoadingDetail$: jest.fn(() => of(false)),
      getSaving$: jest.fn(() => saving),
      getPublishing$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => of(null)),
      getVersions$: jest.fn(() => of([])),
      getVersionsLoading$: jest.fn(() => of(false)),
      load: jest.fn(),
      update: jest.fn(),
      publish: jest.fn(),
      loadVersions: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'b1' })),
            snapshot: { paramMap: convertToParamMap({ id: 'b1' }) },
          },
        },
        { provide: AdminDocumentBlocksFacade, useValue: facade },
        { provide: AuthenticationFacade, useValue: { canAccessAdminOnlyAdministration$: isAdmin } },
      ],
    });

    const fixture = TestBed.createComponent(DocumentBuildingBlockEditorPageComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('seeds the draft and renders placeholders and text', () => {
    const { component, element } = create();

    expect(facade['load']).toHaveBeenCalledWith('b1');
    expect(component.roleOptions()).toEqual([{ key: 'a', label: 'Party A' }]);
    expect(element.querySelectorAll('[data-testid="doc-role-row"]')).toHaveLength(1);
    expect(element.querySelector('framework-document-text-editor')).not.toBeNull();
  });

  it('saves name, category, locked and content', () => {
    const { component } = create();

    component.patch({ category: ' Legal ', locked: false });
    component.setMarkdown('Changed');
    component.save();

    expect(facade['update']).toHaveBeenCalledWith('b1', {
      name: 'NDA clause',
      category: 'Legal',
      locked: false,
      content: expect.objectContaining({ markdown: { en: 'Changed' } }),
    });

    saving.next(true);
    saving.next(false);
    expect(component.dirty()).toBe(false);
  });

  it('publishes only unpublished changes, for admins', () => {
    const { fixture, component, element } = create(block({ hasUnpublishedChanges: true }));

    expect(component.canPublish()).toBe(true);
    component.setTitle('Changed');
    expect(component.canPublish()).toBe(false);

    isAdmin.next(false);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="doc-block-publish"]')).toBeNull();
  });

  it('adds and removes languages', () => {
    const { component } = create();

    component.setLanguages(['en', 'de']);
    expect(component.draft()?.content.markdown).toEqual({
      en: 'Signed [[signature:a:s1]]',
      de: 'Signed [[signature:a:s1]]',
    });

    component.selectLanguage('de');
    component.setLanguages(['en']);
    expect(component.language()).toBe('en');
  });
});
