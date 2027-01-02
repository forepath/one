import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type DocumentBuildingBlockListItem } from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';

import { AdminDocumentBlocksFacade } from '../../state/admin-document-blocks/admin-document-blocks.facade';

import { AdminDocumentBlocksListComponent } from './admin-document-blocks-list.component';

const row = (patch: Partial<DocumentBuildingBlockListItem> = {}): DocumentBuildingBlockListItem => ({
  id: 'b1',
  number: 'BLK-00001',
  name: 'NDA clause',
  category: 'Legal',
  locked: true,
  languages: ['en'],
  currentVersion: 0,
  currentVersionId: null,
  hasUnpublishedChanges: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  archivedAt: null,
  ...patch,
});

describe('AdminDocumentBlocksListComponent', () => {
  let facade: Record<string, jest.Mock>;
  let lastCreated: BehaviorSubject<string | null>;
  let isAdmin: BehaviorSubject<boolean>;

  function create() {
    lastCreated = new BehaviorSubject<string | null>(null);
    isAdmin = new BehaviorSubject(false);
    facade = {
      getItems$: jest.fn(() => of([row()])),
      getTotal$: jest.fn(() => of(1)),
      getLoading$: jest.fn(() => of(false)),
      getCreating$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => of(null)),
      getPublishing$: jest.fn(() => of(false)),
      getArchiving$: jest.fn(() => of(false)),
      getVersions$: jest.fn(() => of([])),
      getVersionsLoading$: jest.fn(() => of(false)),
      getLastCreatedId$: jest.fn(() => lastCreated),
      loadList: jest.fn(),
      create: jest.fn(),
      publish: jest.fn(),
      archive: jest.fn(),
      unarchive: jest.fn(),
      loadVersions: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        provideRouter([]),
        { provide: AdminDocumentBlocksFacade, useValue: facade },
        { provide: AuthenticationFacade, useValue: { canAccessAdminOnlyAdministration$: isAdmin } },
      ],
    });

    const fixture = TestBed.createComponent(AdminDocumentBlocksListComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('renders the blocks with their category', async () => {
    const { fixture, element } = create();

    await fixture.whenStable();
    expect(element.textContent).toContain('NDA clause');
    expect(element.textContent).toContain('Legal');
  });

  it('hides publish for managers and disables versions before the first publish', () => {
    const { component } = create();
    const menu = component.rowMenu(row());

    expect(menu.map((item) => item.id)).not.toContain('publish');
    expect(menu.find((item) => item.id === 'versions')?.disabled).toBe(true);

    isAdmin.next(true);
    expect(component.rowMenu(row()).map((item) => item.id)).toContain('publish');
  });

  it('creates a locked block by default and opens its editor', () => {
    const { component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.openCreate();
    component.createName.set('Liability');
    component.createCategory.set('Legal');
    component.submitCreate();

    expect(facade['create']).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Liability', category: 'Legal', locked: true, content: expect.any(Object) }),
    );

    lastCreated.next('b9');
    expect(navigate).toHaveBeenCalledWith(['/administration/documents/building-blocks', 'b9']);
  });

  it('reloads quietly when somebody else has changed something', () => {
    const changes = new Subject();

    TestBed.overrideProvider(LiveConnection, { useValue: { watch: jest.fn(() => changes) } });
    create();
    facade['reload'] = jest.fn();
    changes.next(null);

    expect(facade['reload']).toHaveBeenCalledWith(true);
  });
});
