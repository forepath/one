import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  AtlassianContextImportFacade,
  ClientsFacade,
  ContextImportAdminService,
  KnowledgeFacade,
  TicketsFacade,
  deleteExternalImportConfigFailure,
  deleteExternalImportConfigSuccess,
  runExternalImportConfigFailure,
  runExternalImportConfigSuccess,
  testAtlassianConnectionSuccess,
  type AtlassianSiteConnectionDto,
  type ExternalImportConfigDto,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { FPC_DEFAULT_PAGE_SIZE } from '@forepath/shared/frontend/ui-components';
import { Actions } from '@ngrx/effects';
import { BehaviorSubject, of, Subject, type Observable } from 'rxjs';

import { AtlassianImportAdminComponent } from './atlassian-import-admin.component';

function connection(id: string): AtlassianSiteConnectionDto {
  return {
    id,
    label: `Site ${id}`,
    baseUrl: `https://${id}.atlassian.net`,
    authType: 'token',
    accountEmail: 'a@b.com',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as AtlassianSiteConnectionDto;
}

function config(id: string): ExternalImportConfigDto {
  return {
    id,
    provider: 'atlassian',
    importKind: 'jira',
    atlassianConnectionId: 'c-1',
    clientId: 'client-1',
    enabled: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  } as ExternalImportConfigDto;
}

describe('AtlassianImportAdminComponent', () => {
  let fixture: ComponentFixture<AtlassianImportAdminComponent>;
  let component: AtlassianImportAdminComponent;
  let actions$: Subject<{ type: string }>;
  let facade: Record<string, unknown>;
  let service: Record<string, jest.Mock>;
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; notify: jest.Mock };

  beforeEach(async () => {
    actions$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), notify: jest.fn() };
    facade = {
      connections$: new BehaviorSubject([connection('c-1')]),
      configs$: new BehaviorSubject([]),
      loading$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      saving$: new BehaviorSubject(false),
      deleting$: new BehaviorSubject(false),
      runningConfigId$: new BehaviorSubject(null),
      testingConnectionId$: new BehaviorSubject(null),
      clearingMarkersId$: new BehaviorSubject(null),
      loadConnections: jest.fn(),
      loadConfigs: jest.fn(),
      clearError: jest.fn(),
      clearTestResult: jest.fn(),
    };
    service = {
      listConnections: jest.fn(
        (): Observable<AtlassianSiteConnectionDto[]> => of([connection('c-1'), connection('c-2')]),
      ),
      listConfigs: jest.fn((): Observable<ExternalImportConfigDto[]> => of([config('f-1')])),
      deleteConfig: jest.fn(() => of(undefined)),
    };

    await TestBed.configureTestingModule({
      imports: [AtlassianImportAdminComponent],
      providers: [
        provideRouter([]),
        { provide: AtlassianContextImportFacade, useValue: facade },
        { provide: ContextImportAdminService, useValue: service },
        { provide: Actions, useValue: actions$ },
        { provide: NotifyService, useValue: notify },
        { provide: ClientsFacade, useValue: { clients$: of([]), loadClients: jest.fn() } },
        { provide: TicketsFacade, useValue: { tickets$: of([]), loadTickets: jest.fn() } },
        { provide: KnowledgeFacade, useValue: { tree$: of([]), loadTree: jest.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AtlassianImportAdminComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('loads one server page per table instead of the load-all chain', () => {
    const pageQuery = { search: undefined, limit: FPC_DEFAULT_PAGE_SIZE + 1, offset: 0 };

    expect(service['listConnections']).toHaveBeenCalledWith(pageQuery);
    expect(service['listConfigs']).toHaveBeenCalledWith(pageQuery);
    expect(component.connectionsPage.rows().map((c) => c.id)).toEqual(['c-1', 'c-2']);
    expect(component.configsPage.hasNext()).toBe(false);
  });

  it('keeps the full connection list for the config editors (one bounded request)', () => {
    expect(facade['loadConnections']).toHaveBeenCalledWith();
    expect(component.connections().map((c) => c.id)).toEqual(['c-1']);
  });

  it('requests the next page with an offset when the page changes', () => {
    component.connectionsPage.page.set(2);
    TestBed.tick();

    expect(service['listConnections']).toHaveBeenLastCalledWith({
      search: undefined,
      limit: FPC_DEFAULT_PAGE_SIZE + 1,
      offset: FPC_DEFAULT_PAGE_SIZE,
    });
  });

  it('reloads the config page after a run or a delete', () => {
    service['listConfigs'].mockClear();

    actions$.next(runExternalImportConfigSuccess({ id: 'f-1' }));
    actions$.next(deleteExternalImportConfigSuccess({ id: 'f-1' }));

    expect(service['listConfigs']).toHaveBeenCalledTimes(2);
  });

  it('reloads the current pages and the connection list after a bulk action', async () => {
    service['listConfigs'].mockClear();
    service['listConnections'].mockClear();
    component.selectedConfigIds.set(['f-1']);

    component.onConfirmBulkDeleteConfigs();
    await new Promise((resolve) => setTimeout(resolve));

    expect(service['deleteConfig']).toHaveBeenCalledWith('f-1');
    expect(service['listConfigs']).toHaveBeenCalled();
    expect(service['listConnections']).toHaveBeenCalled();
    expect(facade['loadConnections']).toHaveBeenCalledTimes(2);
    expect(notify.result).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success' }));
  });

  it('shows the connection test result as a toast', () => {
    actions$.next(
      testAtlassianConnectionSuccess({
        connectionId: 'c-1',
        result: { ok: false, message: 'Unauthorized', testedAt: '2026-01-01T00:00:00Z' },
      }),
    );

    expect(notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'warning', title: 'Connection test failed.', message: 'Unauthorized' }),
    );
    expect(facade['clearTestResult']).toHaveBeenCalled();
  });

  it('toasts row action failures and keeps failures of an open dialog inline', () => {
    actions$.next(runExternalImportConfigFailure({ error: 'quota' }));
    expect(notify.error).toHaveBeenCalledWith('quota');

    component.deleteConfigModalOpen.set(true);
    actions$.next(deleteExternalImportConfigFailure({ error: 'in use' }));
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledTimes(1);
    expect(component.dialogError()).toBe('in use');
  });
});
