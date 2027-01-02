import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { type AdminDocumentListItem } from '@decabill/documents-api';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';

import { AdminDocumentsService } from '../../services/admin-documents.service';
import { AdminDocumentsFacade } from '../../state/admin-documents/admin-documents.facade';

import { AdminDocumentsListComponent } from './admin-documents-list.component';

jest.mock('../document-create-modal/document-create-modal.component', () => {
  const { Component, input, model, output } = jest.requireActual('@angular/core');

  @Component({
    selector: 'framework-document-create-modal',
    standalone: true,
    template: '',
  })
  class DocumentCreateModalComponent {
    readonly open = model(false);
    readonly linkType = input(null);
    readonly targetId = input(null);
    readonly templateId = input(null);
    closed = output();
    created = output();
  }

  return { DocumentCreateModalComponent };
});

const row = (patch: Partial<AdminDocumentListItem> = {}): AdminDocumentListItem => ({
  id: 'd1',
  number: 'DOC-2026-00001',
  title: 'Service agreement',
  language: 'en',
  status: 'in_progress',
  source: 'editor',
  templateId: null,
  templateVersionId: null,
  customerUserId: null,
  partyCounts: { signers: 2, signed: 1, cc: 0 },
  sentAt: '2026-12-18T10:00:00Z',
  expiresAt: null,
  completedAt: null,
  declinedAt: null,
  voidedAt: null,
  expiredAt: null,
  createdAt: '2026-12-17T10:00:00Z',
  updatedAt: '2026-12-18T10:00:00Z',
  ...patch,
});

describe('AdminDocumentsListComponent', () => {
  let facade: Record<string, jest.Mock>;
  let service: Record<string, jest.Mock>;
  let notify: Record<string, jest.Mock>;
  let acting$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  function create(query: Record<string, string> = {}) {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    acting$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    facade = {
      getItems$: jest.fn(() =>
        of([row(), row({ id: 'd2', status: 'draft', partyCounts: { signers: 0, signed: 0, cc: 0 } })]),
      ),
      getTotal$: jest.fn(() => of(2)),
      getLoading$: jest.fn(() => of(false)),
      getActing$: jest.fn(() => acting$),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => mutationError$),
      loadList: jest.fn(),
      void: jest.fn(),
      delete: jest.fn(),
    };
    service = {
      downloadContent: jest.fn(() => of(new Blob(['%PDF']))),
      downloadFinal: jest.fn(() => of(new Blob(['%PDF']))),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: LiveConnection, useValue: { watch: () => EMPTY } },
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: AdminDocumentsFacade, useValue: facade },
        { provide: AdminDocumentsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(AdminDocumentsListComponent);

    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('loads and renders the documents with signing progress', async () => {
    const { fixture, element } = create();

    await fixture.whenStable();
    expect(facade['loadList']).toHaveBeenCalledWith(expect.objectContaining({ page: 1, status: null }));
    expect(element.textContent).toContain('Service agreement');
    expect(element.textContent).toContain('1 / 2');
  });

  it('toasts the outcome of void / delete (the list error is for loads only)', () => {
    const { component } = create();

    component.deleteTarget.set(row());
    component.confirmDelete();
    acting$.next(true);
    mutationError$.next('Forbidden');
    acting$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Forbidden');
    expect(component.error()).toBeNull();

    component.confirmDelete();
    acting$.next(true);
    mutationError$.next(null);
    acting$.next(false);
    expect(notify['success']).toHaveBeenCalledWith('Document deleted.');
  });

  it('filters by status', async () => {
    const { fixture, component } = create();

    component.setStatus('completed');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(facade['loadList']).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed' }));
  });

  it('offers actions by status', () => {
    const { component } = create();

    expect(component.rowMenu(row()).map((item) => item.id)).toEqual(['open', 'content', 'copy-id', 'void']);
    expect(component.rowMenu(row({ status: 'draft' })).map((item) => item.id)).toEqual(['open', 'copy-id', 'delete']);
    expect(component.rowMenu(row({ status: 'completed' })).map((item) => item.id)).toContain('final');
  });

  it('voids with a reason and deletes drafts', () => {
    const { component } = create();

    component.onRowAction(row(), 'void');
    expect(component.voidOpen()).toBe(true);
    component.confirmVoid();
    expect(facade['void']).not.toHaveBeenCalled();
    component.voidReason.set(' Wrong customer ');
    component.confirmVoid();
    expect(facade['void']).toHaveBeenCalledWith('d1', 'Wrong customer');

    component.onRowAction(row({ id: 'd2', status: 'draft' }), 'delete');
    component.confirmDelete();
    expect(facade['delete']).toHaveBeenCalledWith('d2');
  });

  it('opens, creates and downloads', () => {
    const { component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    Object.assign(URL, { createObjectURL: jest.fn(() => 'blob:x'), revokeObjectURL: jest.fn() });
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    component.create();
    expect(component.createOpen()).toBe(true);
    expect(component.createLinkType()).toBeNull();
    component.onRowAction(row(), 'open');
    expect(navigate).toHaveBeenCalledWith(['/administration/documents', 'd1']);
    component.onRowAction(row(), 'content');
    expect(service['downloadContent']).toHaveBeenCalledWith('d1');
  });

  it('opens the create dialog from old /new links and drops the query when it closes', () => {
    const targetId = '11111111-1111-4111-8111-111111111111';
    const { component } = create({ new: '1', linkType: 'offer', targetId });
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    expect(component.createOpen()).toBe(true);
    expect(component.createLinkType()).toBe('offer');
    expect(component.createTargetId()).toBe(targetId);

    component.onCreateClosed();
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { new: null, linkType: null, targetId: null, templateId: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }),
    );
  });

  it('keeps the URL when the dialog was opened by the plus', () => {
    const { component } = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.create();
    component.onCreateClosed();
    expect(navigate).not.toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ new: null }) }),
    );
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
