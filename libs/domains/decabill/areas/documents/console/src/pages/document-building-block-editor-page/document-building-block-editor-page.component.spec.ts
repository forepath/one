import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { type DocumentBuildingBlockResponse } from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { AdminDocumentBlocksFacade } from '../../state/admin-document-blocks/admin-document-blocks.facade';

import { DocumentBuildingBlockEditorPageComponent } from './document-building-block-editor-page.component';

jest.mock('@milkdown/crepe', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.crepe);
jest.mock('@milkdown/kit/core', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.core);
jest.mock('@milkdown/kit/prose/state', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.state);
jest.mock('@milkdown/kit/prose/view', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.view);
jest.mock('@milkdown/kit/utils', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.utils);
jest.mock('@milkdown/plugin-listener', () => jest.requireActual('../../testing/milkdown.testing').MILKDOWN.listener);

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
  entryVersion: 'v1',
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
  let selected: BehaviorSubject<DocumentBuildingBlockResponse>;
  let conflict: BehaviorSubject<boolean>;
  let changes: Subject<unknown>;

  function create(initial = block()) {
    selected = new BehaviorSubject(initial);
    conflict = new BehaviorSubject(false);
    changes = new Subject();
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
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LiveConnection, useValue: { watch: jest.fn(() => changes) } },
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

    expect(facade['update']).toHaveBeenCalledWith(
      'b1',
      {
        name: 'NDA clause',
        category: 'Legal',
        locked: false,
        content: expect.objectContaining({ markdown: { en: 'Changed' } }),
      },
      'v1',
    );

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

  it('keeps the input when somebody else has changed the same, and lets the person compare', () => {
    const { fixture, component, element } = create(block());

    component.patch({ name: 'Mine' });
    changes.next(null);
    expect(facade['load']).toHaveBeenLastCalledWith('b1');

    selected.next(block({ entryVersion: 'v2', name: 'Theirs' }));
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
