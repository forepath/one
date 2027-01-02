import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type DocumentTemplateListItem } from '@decabill/documents-api';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';

import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';
import { AdminDocumentTemplatesFacade } from '../../state/admin-document-templates/admin-document-templates.facade';

import { AdminDocumentTemplatesListComponent } from './admin-document-templates-list.component';

const row = (patch: Partial<DocumentTemplateListItem> = {}): DocumentTemplateListItem => ({
  id: 't1',
  number: 'TPL-00001',
  name: 'Service agreement',
  description: null,
  languages: ['en', 'de'],
  currentVersion: 1,
  currentVersionId: 'v1',
  publishedLanguages: ['en'],
  hasUnpublishedChanges: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  archivedAt: null,
  ...patch,
});

describe('AdminDocumentTemplatesListComponent', () => {
  let facade: Record<string, jest.Mock>;
  let service: { downloadSpecimen: jest.Mock };
  let lastCreated: BehaviorSubject<string | null>;
  let isAdmin: BehaviorSubject<boolean>;
  let archiving$: BehaviorSubject<boolean>;
  let notify: Record<string, jest.Mock>;

  function create() {
    lastCreated = new BehaviorSubject<string | null>(null);
    isAdmin = new BehaviorSubject(true);
    archiving$ = new BehaviorSubject(false);
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    facade = {
      getItems$: jest.fn(() => of([row(), row({ id: 't2', archivedAt: '2026-12-03T00:00:00Z' })])),
      getTotal$: jest.fn(() => of(2)),
      getLoading$: jest.fn(() => of(false)),
      getCreating$: jest.fn(() => of(false)),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => of(null)),
      getPublishing$: jest.fn(() => of(false)),
      getArchiving$: jest.fn(() => archiving$),
      getVersions$: jest.fn(() =>
        of([{ id: 'v1', number: 'TPL-00001', version: 1, languages: ['en'], publishedAt: 'x' }]),
      ),
      getVersionsLoading$: jest.fn(() => of(false)),
      getLastCreatedId$: jest.fn(() => lastCreated),
      loadList: jest.fn(),
      create: jest.fn(),
      publish: jest.fn(),
      archive: jest.fn(),
      unarchive: jest.fn(),
      loadVersions: jest.fn(),
    };
    service = { downloadSpecimen: jest.fn(() => of(new Blob(['%PDF']))) };
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        provideRouter([]),
        { provide: AdminDocumentTemplatesFacade, useValue: facade },
        { provide: AdminDocumentTemplatesService, useValue: service },
        { provide: AuthenticationFacade, useValue: { canAccessAdminOnlyAdministration$: isAdmin } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(AdminDocumentTemplatesListComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('loads the first page and renders the rows', async () => {
    const { fixture, element } = create();

    await fixture.whenStable();
    expect(facade['loadList']).toHaveBeenCalledWith(expect.objectContaining({ page: 1, includeArchived: false }));
    expect(element.textContent).toContain('Service agreement');
  });

  it('toasts a finished archive row action', () => {
    const { component } = create();

    component.onRowAction(row(), 'archive');
    archiving$.next(true);
    archiving$.next(false);

    expect(facade['archive']).toHaveBeenCalledWith('t1');
    expect(notify['success']).toHaveBeenCalledWith('Template archived.');
  });

  it('offers publish to admins only', () => {
    const { component } = create();

    expect(component.rowMenu(row()).map((item) => item.id)).toContain('publish');
    expect(component.rowMenu(row({ archivedAt: 'x' })).map((item) => item.id)).toContain('unarchive');

    isAdmin.next(false);
    expect(component.rowMenu(row()).map((item) => item.id)).not.toContain('publish');
  });

  it('dispatches the row actions', () => {
    const { component } = create();

    component.onRowAction(row(), 'publish');
    component.onRowAction(row(), 'archive');
    component.onRowAction(row(), 'unarchive');
    component.onRowAction(row(), 'versions');

    expect(facade['publish']).toHaveBeenCalledWith('t1');
    expect(facade['archive']).toHaveBeenCalledWith('t1');
    expect(facade['unarchive']).toHaveBeenCalledWith('t1');
    expect(facade['loadVersions']).toHaveBeenCalledWith('t1');
    expect(component.versionsOpen()).toBe(true);
  });

  it('creates a template and opens its editor', () => {
    const { component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.openCreate();
    component.createName.set('  NDA  ');
    component.submitCreate();

    expect(facade['create']).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'NDA', definition: expect.objectContaining({ blocks: [] }) }),
    );

    lastCreated.next('t9');
    expect(navigate).toHaveBeenCalledWith(['/administration/documents/templates', 't9']);
    expect(component.createOpen()).toBe(false);
  });

  it('toggles archived templates', async () => {
    const { fixture, component } = create();

    component.toggleArchived();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(facade['loadList']).toHaveBeenLastCalledWith(expect.objectContaining({ includeArchived: true }));
  });

  it('downloads a specimen of a version', () => {
    const { component } = create();
    const createUrl = jest.fn(() => 'blob:x');

    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    component.openVersions(row());
    component.downloadSpecimen({ versionId: 'v1', language: 'en' });

    expect(service.downloadSpecimen).toHaveBeenCalledWith('t1', 'v1', 'en');
    expect(createUrl).toHaveBeenCalled();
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
