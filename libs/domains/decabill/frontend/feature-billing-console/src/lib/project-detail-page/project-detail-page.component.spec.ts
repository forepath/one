import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  AdminBillingService,
  AdminProjectsService,
  AdminVehiclesService,
  ProjectBoardSocketFacade,
  ProjectTimeEntriesFacade,
  ProjectTimeEntriesService,
  ProjectsFacade,
  ProjectsService,
  type ProjectTimeEntryResponse,
  BillingCapabilitiesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, EMPTY, of, throwError } from 'rxjs';

import { ProjectDetailPageComponent } from './project-detail-page.component';
import { parseProjectDetailTab } from './project-detail-tabs';

jest.mock('../project-board/project-board.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-project-board', standalone: true, template: '' })
  class ProjectBoardComponent {}

  return { ProjectBoardComponent };
});
jest.mock('../project-statistics/project-statistics.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-project-statistics', standalone: true, template: '' })
  class ProjectStatisticsComponent {}

  return { ProjectStatisticsComponent };
});
jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Facade / service stub: unknown members are spies returning `of([])` that can also be subscribed to. */
function stub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key) => {
      if (typeof key !== 'string' || key === 'then') return undefined;

      if (!(key in target)) {
        const fn = jest.fn(() => of([]));

        Object.assign(fn, {
          subscribe: (...args: unknown[]) => (of([]).subscribe as (...a: unknown[]) => unknown)(...args),
          pipe: (...ops: unknown[]) => (of([]).pipe as (...o: unknown[]) => unknown)(...ops),
        });
        target[key] = fn;
      }

      return target[key];
    },
  });
}

const entry = (id: string, billed = false): ProjectTimeEntryResponse =>
  ({
    id,
    projectId: 'pr1',
    recordedByUserId: 'u1',
    durationMinutes: 30,
    description: `Work ${id}`,
    startedAt: '2026-10-01T08:00:00Z',
    endedAt: '2026-10-01T08:30:00Z',
    recordedAt: '2026-10-01T08:00:00Z',
    billedAt: billed ? '2026-10-02T00:00:00Z' : null,
    invoiceId: billed ? 'inv' : null,
    createdAt: '2026-10-01T08:00:00Z',
  }) as ProjectTimeEntryResponse;

describe('ProjectDetailPageComponent (time entries bulk Delete)', () => {
  let service: Record<string, jest.Mock>;
  let timeFacade: Record<string, unknown>;
  let authService: { getUser: jest.Mock };
  let component: ProjectDetailPageComponent;
  let notify: Record<string, jest.Mock>;
  let timeSaving$: BehaviorSubject<boolean>;
  let timeMutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    service = { delete: jest.fn() };
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    timeSaving$ = new BehaviorSubject(false);
    timeMutationError$ = new BehaviorSubject<string | null>(null);
    timeFacade = stub({
      saving$: timeSaving$,
      mutationError$: timeMutationError$,
      entries$: of([entry('t1'), entry('t2'), entry('t3', true)]),
      load: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    });
    authService = {
      getUser: jest.fn((id: string) =>
        of({ id, email: `${id}@example.com`, role: 'manager', createdAt: '', updatedAt: '' }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: BillingCapabilitiesFacade, useValue: { postalDeliveryAvailable$: of(false) } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: new Map(), queryParamMap: convertToParamMap({}) },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        { provide: Router, useValue: { events: EMPTY, url: '/', navigate: jest.fn(), createUrlTree: jest.fn() } },
        { provide: ProjectTimeEntriesService, useValue: stub(service) },
        { provide: ProjectTimeEntriesFacade, useValue: timeFacade },
        { provide: ProjectsFacade, useValue: stub() },
        { provide: ProjectsService, useValue: stub() },
        { provide: AdminProjectsService, useValue: stub() },
        { provide: AdminVehiclesService, useValue: stub() },
        { provide: AdminBillingService, useValue: stub() },
        { provide: ProjectBoardSocketFacade, useValue: stub() },
        {
          provide: AuthenticationFacade,
          useValue: { user$: of({ id: 'u1', email: 'u1@example.com', role: 'admin' }) },
        },
        { provide: AuthService, useValue: authService },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ProjectDetailPageComponent());
    component.projectId = 'pr1';
    component.isAdminView.set(true);
  });

  it('deletes each selected unbilled entry (billed ones are skipped), per-item results incl. denied', async () => {
    service['delete'].mockImplementation((_project: string, id: string) =>
      id === 't2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.selectedTimeEntries.set(['t1', 't2', 't3']);

    await component.deleteSelectedTimeEntries();

    expect(service['delete']).toHaveBeenCalledTimes(2);
    expect(service['delete']).not.toHaveBeenCalledWith('pr1', 't3');
    expect(notify['result']).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/1 done.*1 not allowed|1 not allowed.*1 done/s) }),
    );
    // Reloads the current page (replace-page), not page 1 / an append.
    expect(timeFacade['load']).toHaveBeenLastCalledWith('pr1', 1, 25, '');
  });

  it('toasts time entry outcomes of its own dialogs only (failures keep the dialog open)', () => {
    component['registerTimeEntryModalCloseWatchers']();

    // A mutation of the embedded board (no time dialog of the page open): no toast here.
    timeSaving$.next(true);
    timeMutationError$.next('Board failure');
    timeSaving$.next(false);
    expect(notify['error']).not.toHaveBeenCalled();

    component.editTimeModalOpen.set(true);
    timeSaving$.next(true);
    timeMutationError$.next('Saving failed');
    timeSaving$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Saving failed');
    expect(component.editTimeModalOpen()).toBe(true);

    timeSaving$.next(true);
    timeMutationError$.next(null);
    timeSaving$.next(false);
    expect(notify['success']).toHaveBeenCalledWith('Time entry saved.');
    expect(component.editTimeModalOpen()).toBe(false);
  });

  it('switches the board view from the page header (table by default, URL view= like the board)', () => {
    const router = TestBed.inject(Router) as unknown as { navigate: jest.Mock };

    localStorage.clear();
    expect(component.boardViewMode()).toBe('table');

    component.setBoardView('lanes');

    expect(component.boardViewMode()).toBe('lanes');
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { view: 'lanes' }, queryParamsHandling: 'merge' }),
    );
  });

  it('reloads the current page with its size after a bulk action', async () => {
    service['delete'].mockReturnValue(of(undefined));
    component.timePage.set(3);
    component.timePageSize.set(50);
    component.selectedTimeEntries.set(['t1']);

    await component.deleteSelectedTimeEntries();

    expect(timeFacade['load']).toHaveBeenLastCalledWith('pr1', 3, 50, '');
    expect(component.selectedTimeEntries()).toEqual([]);
  });

  it('bill time: article positions need an article, prefill from it and send the article id', () => {
    const projectsFacade = TestBed.inject(ProjectsFacade) as unknown as Record<string, jest.Mock>;

    component.billFormFrom = '2026-10-01T08:00';
    component.billFormTo = '2026-10-31T18:00';
    component.billBoundsEntryCount.set(2);
    component.addBillTimeLineItem();

    const [line] = component.billCustomLineItems;

    component.onBillTimePositionTypeChange(line, 'article');
    expect(component.hasValidBillTimeCustomLineItems()).toBe(false);

    line.inventoryArticleId = 'art-1';
    component.onBillTimeArticlePicked(line, {
      name: 'Switch',
      unit: 'piece',
      salesPriceNet: null,
      taxCategory: 'reduced',
    } as never);
    line.unitPriceNet = 80;
    expect(line).toEqual(expect.objectContaining({ description: 'Switch', unitPriceNet: 80, taxCategory: 'reduced' }));
    expect(component.hasValidBillTimeCustomLineItems()).toBe(true);

    component.submitBillTime();
    expect(projectsFacade['billProjectTime']).toHaveBeenCalledWith(
      'pr1',
      expect.objectContaining({
        notifyCustomer: true,
        includeTime: true,
        lineItems: [
          { description: 'Switch', quantity: 1, unitPriceNet: 80, taxCategory: 'reduced', inventoryArticleId: 'art-1' },
        ],
      }),
      false,
    );

    // Number inputs report strings; the positions must still reach the API as numbers.
    line.quantity = '2' as unknown as number;
    line.unitPriceNet = '80.5' as unknown as number;
    component.submitBillTime();
    expect(projectsFacade['billProjectTime']).toHaveBeenLastCalledWith(
      'pr1',
      expect.objectContaining({
        lineItems: [expect.objectContaining({ quantity: 2, unitPriceNet: 80.5 })],
      }),
      false,
    );

    component.billNotifyCustomer = false;
    component.submitBillTime();
    expect(projectsFacade['billProjectTime']).toHaveBeenLastCalledWith(
      'pr1',
      expect.objectContaining({ notifyCustomer: false }),
      false,
    );

    // With a postal provider the invoice can go out as a letter (issued without email).
    Object.defineProperty(component, 'postalAvailable', { value: () => true });
    component.billDelivery = 'letter';
    component.submitBillTime();
    expect(projectsFacade['billProjectTime']).toHaveBeenLastCalledWith(
      'pr1',
      expect.objectContaining({ notifyCustomer: false }),
      true,
    );
  });

  it('bill effort: bills trips without time entries and sends the switches when travel is charged', () => {
    const projectsFacade = TestBed.inject(ProjectsFacade) as unknown as Record<string, jest.Mock>;

    component.billFormFrom = '2026-10-01T08:00';
    component.billFormTo = '2026-10-31T18:00';
    component.billBoundsEntryCount.set(0);
    component.billBoundsTripCount.set(3);

    // Without a travel price the trips are not billable: nothing to bill.
    expect(component.hasBillableSelection()).toBe(false);

    component.billHasTravelPrice.set(true);
    expect(component.hasBillableSelection()).toBe(true);

    component.billIncludeTravel = false;
    expect(component.hasBillableSelection()).toBe(false);

    component.billIncludeTravel = true;
    component.billIncludeTime = false;
    component.submitBillTime();
    expect(projectsFacade['billProjectTime']).toHaveBeenLastCalledWith(
      'pr1',
      expect.objectContaining({ includeTime: false, includeTravel: true }),
      false,
    );
  });

  it('describes the billed travel in the success message', () => {
    const message = component.billResultMessage({
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-1',
      billedMinutes: 90,
      amountNet: 250,
      billedTripCount: 2,
      travelKm: 120.5,
      travelMinutes: 75,
      travelAmountNet: 80,
    });

    expect(message).toContain('INV-1');
    expect(message).toContain('1h 30m');
    expect(message).toContain('km');
    expect(message).toContain('1h 15m');
  });

  it('statistics tab: admin view only, customers fall back to the board', () => {
    expect(component.tabLabel('statistics')).toBe('Statistics');
    expect(parseProjectDetailTab('statistics', true)).toBe('statistics');
    expect(parseProjectDetailTab('statistics', false)).toBe('board');
    expect(parseProjectDetailTab('statistics')).toBe('board');
    expect(parseProjectDetailTab('nope', true)).toBe('board');
  });

  it('time entries: the employee defaults to the signed-in account and is sent only when it differs', () => {
    component.openCreateTimeModal();
    expect(component.timeFormEmployeeUserId).toBe('u1');

    component.submitTimeEntry();
    expect(timeFacade['create']).toHaveBeenLastCalledWith('pr1', expect.not.objectContaining({ employeeUserId: 'u1' }));

    component.timeFormEmployeeUserId = 'u2';
    component.submitTimeEntry();
    expect(timeFacade['create']).toHaveBeenLastCalledWith('pr1', expect.objectContaining({ employeeUserId: 'u2' }));
  });

  it('time entries: editing resets the employee to the recorder with null and labels other employees', () => {
    const other = { ...entry('t9'), employeeUserId: 'u2' };

    component.openEditTimeModal(other);
    expect(component.editTimeFormEmployeeUserId).toBe('u2');
    expect(authService.getUser).toHaveBeenCalledWith('u2');
    expect(component.timeEntryEmployeeLabel(other)).toBe('u2@example.com');
    expect(component.timeEntryEmployeeLabel(entry('t1'))).toBe('');
    expect(component.timeEntryEmployeeLabel({ ...entry('t1'), employeeUserId: 'u1' })).toBe('');

    component.editTimeFormEmployeeUserId = '';
    component.submitEditTimeEntry();
    expect(timeFacade['update']).toHaveBeenLastCalledWith(
      'pr1',
      't9',
      expect.objectContaining({ employeeUserId: null }),
    );
    expect(component.timeColumns().map((column) => column.id)).toContain('employee');
    component.isAdminView.set(false);
    expect(component.timeColumns().map((column) => column.id)).not.toContain('employee');
  });

  it('labels the Travel tab and formats the trip route', () => {
    expect(component.tabLabel('travel')).toBe('Travel');
    expect(component.tripRoute({ startAddress: 'A', endAddress: 'B' } as never)).toBe('A \u2192 B');
    expect(component.tripRoute({ startAddress: null, endAddress: null } as never)).toBe('-');
    expect(component.tripRoute({ startAddress: null, endAddress: 'B' } as never)).toBe('B');
  });
});
