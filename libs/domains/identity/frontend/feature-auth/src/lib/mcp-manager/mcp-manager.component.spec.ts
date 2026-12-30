import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  createMockIdentityAuthEnvironment,
  IDENTITY_AUTH_ENVIRONMENT,
  initialMcpAdminState,
  McpAdminFacade,
  updateMcpSettingsFailure,
  type McpAdminState,
  type McpOperation,
  type McpSettings,
} from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { provideMockActions } from '@ngrx/effects/testing';
import { Subject } from 'rxjs';

import { IdentityMcpManagerComponent } from './mcp-manager.component';

const settings: McpSettings = {
  enabled: true,
  unavailableReason: null,
  allowRead: true,
  allowWrite: true,
  allowDelete: false,
  disabledAreas: ['invoices', 'removed_addon'],
  disabledOperations: ['createTicket'],
  endpointPath: '/mcp',
  requiredScope: 'mcp:write',
  updatedAt: null,
};
const operation = (id: string, area: string, access: McpOperation['access']): McpOperation => ({
  id,
  area,
  access,
  type: 'request',
  summary: `Summary ${id}`,
  scopes: [],
});

describe('IdentityMcpManagerComponent', () => {
  let fixture: ComponentFixture<IdentityMcpManagerComponent>;
  let actions$: Subject<unknown>;
  const state = signal<McpAdminState>(initialMcpAdminState);
  const facade = {
    state,
    loadSettings: jest.fn(),
    loadOperations: jest.fn(),
    loadActivity: jest.fn(),
    updateSettings: jest.fn(),
  };
  const notify = { success: jest.fn(), error: jest.fn() };
  const element = (testId: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${testId}"]`);

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
    });
    actions$ = new Subject();
    state.set({
      ...initialMcpAdminState,
      settings,
      operations: [
        operation('listTickets', 'tickets', 'read'),
        operation('createTicket', 'tickets', 'write'),
        operation('deleteTicket', 'tickets', 'delete'),
        operation('listInvoices', 'invoices', 'read'),
      ],
    });
    TestBed.configureTestingModule({
      imports: [IdentityMcpManagerComponent],
      providers: [
        { provide: McpAdminFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: createMockIdentityAuthEnvironment({ tenantId: 'acme' }) },
        provideMockActions(() => actions$ as never),
      ],
    });
    fixture = TestBed.createComponent(IdentityMcpManagerComponent);
    fixture.detectChanges();
  });

  it('loads settings and operations and shows status and address', () => {
    expect(facade.loadSettings).toHaveBeenCalled();
    expect(facade.loadOperations).toHaveBeenCalled();
    expect(facade.loadActivity).not.toHaveBeenCalled();
    expect(element('mcp-status')?.textContent?.trim()).toBe('On');
    expect(element('mcp-address')?.textContent).toMatch(/\/mcp\/acme$/);
  });

  it('asks before switching off, not before switching on', () => {
    element('mcp-toggle')?.querySelector('button')?.click();
    expect(fixture.componentInstance.switchOffOpen()).toBe(true);
    expect(facade.updateSettings).not.toHaveBeenCalled();

    state.update((current) => ({ ...current, settings: { ...settings, enabled: false } }));
    fixture.detectChanges();
    element('mcp-toggle')?.querySelector('button')?.click();
    expect(facade.updateSettings).toHaveBeenCalledWith({ enabled: true });
  });

  it('explains why the server is unavailable', () => {
    state.update((current) => ({ ...current, settings: { ...settings, unavailableReason: 'authentication_method' } }));
    fixture.detectChanges();

    expect(element('mcp-unavailable')?.textContent).toContain('personal access tokens');
    expect(element('mcp-status')?.textContent?.trim()).toBe('Off');
  });

  it('shows why an operation is blocked and filters', () => {
    const component = fixture.componentInstance;

    expect(component.operations().map((row) => row.blockedBy)).toEqual([null, 'operation', 'access', 'area']);
    component.stateFilter.set('allowed');
    expect(component.visibleOperations().map((row) => row.id)).toEqual(['listTickets']);
    component.clearAccessFilters();
    component.operationQuery.set('summary invoices');
    expect(component.visibleOperations().map((row) => row.id)).toEqual(['listInvoices']);
  });

  it('blocks and allows operations without losing the others', () => {
    fixture.componentInstance.setBlocked(['listTickets'], true);
    expect(facade.updateSettings).toHaveBeenLastCalledWith({ disabledOperations: ['createTicket', 'listTickets'] });
    fixture.componentInstance.setBlocked(['createTicket'], false);
    expect(facade.updateSettings).toHaveBeenLastCalledWith({ disabledOperations: [] });
  });

  it('saves the rules and keeps areas of add-ons that are not installed', () => {
    const component = fixture.componentInstance;

    component.openRules();
    expect(component.rulesForm).toEqual({
      allowRead: true,
      allowWrite: true,
      allowDelete: false,
      allowedAreas: ['tickets'],
    });
    component.rulesForm.allowedAreas = ['invoices'];
    component.saveRules();
    expect(facade.updateSettings).toHaveBeenCalledWith({
      allowRead: true,
      allowWrite: true,
      allowDelete: false,
      disabledAreas: ['removed_addon', 'tickets'],
    });
  });

  it('loads the activity page by page and starts over when filtered', () => {
    const component = fixture.componentInstance;

    component.activeTab.set('activity');
    fixture.detectChanges();
    expect(facade.loadActivity).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: '' });
    component.page.set(3);
    fixture.detectChanges();
    expect(facade.loadActivity).toHaveBeenLastCalledWith({ limit: 25, offset: 50, search: '' });
    component.setOutcome('denied');
    fixture.detectChanges();
    expect(facade.loadActivity).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: '', outcome: 'denied' });
  });

  it('reports a failed save', () => {
    actions$.next(updateMcpSettingsFailure({ error: 'nope' }));
    expect(notify.error).toHaveBeenCalledWith('nope');
  });
});
