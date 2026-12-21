import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import {
  AdminProjectsService,
  ProjectsFacade,
  type AdminProjectListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AdminProjectsPageComponent } from './admin-projects-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const project = (id: string, status = 'active'): AdminProjectListItem =>
  ({
    id,
    name: `Project ${id}`,
    status,
    hourlyRateNet: 100,
    currency: 'EUR',
    unbilledMinutes: 0,
    openBillableAmountNet: 0,
  }) as AdminProjectListItem;

describe('AdminProjectsPageComponent (data list)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  const projects$ = of([project('p1'), project('p2'), project('p3', 'archived')]);
  let service: { update: jest.Mock; delete: jest.Mock; getById: jest.Mock };
  let facade: Record<string, unknown>;
  let component: AdminProjectsPageComponent;
  let updating$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = { update: jest.fn(), delete: jest.fn(), getById: jest.fn() };
    updating$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    facade = {
      adminProjects$: projects$,
      adminTotal$: of(3),
      loading$: of(false),
      creating$: of(false),
      updating$,
      deleting$: of(false),
      error$: of(null),
      mutationError$,
      loadAdminProjects: jest.fn(),
      createAdminProject: jest.fn(),
      updateAdminProject: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: NotifyService, useValue: notify },
        { provide: ProjectsFacade, useValue: facade },
        { provide: AdminProjectsService, useValue: service },
        { provide: AuthenticationFacade, useValue: { users$: of([]), loadUsers: jest.fn() } },
        { provide: ActivatedRoute, useValue: {} },
        {
          provide: Router,
          useValue: { serializeUrl: () => '/x', createUrlTree: jest.fn(() => ({})), navigateByUrl: jest.fn() },
        },
      ],
    });
    // Embedded tests set the input through a component ref; the template is not under test here.
    TestBed.overrideTemplate(AdminProjectsPageComponent, '');
    component = TestBed.runInInjectionContext(() => new AdminProjectsPageComponent());
  });

  function render(embeddedUserId: string | null): AdminProjectsPageComponent {
    const fixture = TestBed.createComponent(AdminProjectsPageComponent);

    fixture.componentRef.setInput('embeddedUserId', embeddedUserId);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('routed: loads all customers, the customer picker list, and links the board relative to the page', () => {
    const auth = TestBed.inject(AuthenticationFacade) as unknown as { loadUsers: jest.Mock };
    const router = TestBed.inject(Router) as unknown as { createUrlTree: jest.Mock };
    const page = render(null);

    expect(page.embedded()).toBe(false);
    expect(facade['loadAdminProjects']).toHaveBeenLastCalledWith({ search: undefined, page: 1, pageSize: 25 });
    expect(auth.loadUsers).toHaveBeenCalled();
    expect(page.tableColumns()).toBe(page.columns);

    page.openCreateModal();
    expect(page.createForm.userId).toBe('');

    page.projectLink(project('p1'));
    expect(router.createUrlTree).toHaveBeenLastCalledWith(['p1', 'board'], expect.objectContaining({ relativeTo: {} }));
  });

  it('embedded: loads one customer, creates for that customer, links the admin board, no customer column', () => {
    const auth = TestBed.inject(AuthenticationFacade) as unknown as { loadUsers: jest.Mock };
    const router = TestBed.inject(Router) as unknown as { createUrlTree: jest.Mock };
    const page = render('user-1');

    expect(page.embedded()).toBe(true);
    expect(facade['loadAdminProjects']).toHaveBeenLastCalledWith({
      search: undefined,
      page: 1,
      pageSize: 25,
      userId: 'user-1',
    });
    expect(auth.loadUsers).not.toHaveBeenCalled();
    expect(page.tableColumns().map((column) => column.id)).not.toContain('customer');

    page.openCreateModal();
    expect(page.createModalOpen()).toBe(true);
    page.createForm.name = 'Website';
    page.submitCreate();
    expect(facade['createAdminProject']).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', name: 'Website' }),
    );

    page.projectLink(project('p1'));
    expect(router.createUrlTree).toHaveBeenLastCalledWith(['/administration', 'projects', 'p1', 'board']);

    (facade['loadAdminProjects'] as jest.Mock).mockClear();
    page.paging.reload();
    expect(facade['loadAdminProjects']).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'user-1' }));
  });

  it('toasts a saved project once the edit modal closed', () => {
    const page = render(null);

    page.editModalOpen.set(true);
    updating$.next(true);
    updating$.next(false);

    expect(page.editModalOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('The project was saved.');
  });

  it('toasts a failed save and keeps the edit modal open', () => {
    const page = render(null);

    page.editModalOpen.set(true);
    updating$.next(true);
    mutationError$.next('Save failed');
    updating$.next(false);

    expect(page.editModalOpen()).toBe(true);
    expect(notify.error).toHaveBeenCalledWith('Save failed');
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('has a State column first, the project name as required name column, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true, priority: 1 }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.rowMenu().map((item) => item.id)).toEqual(['open', 'edit', 'delete', 'copy-id']);
  });

  it('bulk Archive calls update per active project and reports per-item results (incl. denied)', async () => {
    service.update.mockImplementation((id: string) =>
      id === 'p2' ? throwError(() => ({ status: 403, message: 'Forbidden' })) : of({}),
    );
    component.selected.set(['p1', 'p2', 'p3']);

    expect(component.canArchiveSelection()).toBe(true);
    await component.archiveSelected();

    expect(service.update).toHaveBeenCalledTimes(2);
    expect(service.update).toHaveBeenCalledWith('p1', { status: 'archived' });
    expect(lastResult()).toEqual(
      expect.objectContaining({ tone: 'warning', message: expect.stringContaining('1 not allowed') }),
    );
    expect(component.selected()).toEqual([]);
  });

  it('bulk Delete calls delete per project; a refused project (unbilled time) is reported as failed', async () => {
    service.delete.mockImplementation((id: string) =>
      id === 'p1' ? throwError(() => ({ status: 409, message: 'Unbilled time' })) : of(undefined),
    );
    component.selected.set(['p1', 'p2']);

    await component.deleteSelected();

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 failed');
  });

  it('create sends the pricing model and drops the limit for hourly projects', () => {
    component.createForm = {
      userId: 'u1',
      name: 'Site',
      hourlyRateNet: 100,
      currency: 'EUR',
      pricingModel: 'hourly',
      priceLimitNet: 900,
    };
    component.submitCreate();

    expect(facade['createAdminProject']).toHaveBeenCalledWith(
      expect.objectContaining({ pricingModel: 'hourly', priceLimitNet: null }),
    );
  });

  it('create requires a price limit for capped / fixed projects', () => {
    component.createForm = {
      userId: 'u1',
      name: 'Site',
      hourlyRateNet: 100,
      currency: 'EUR',
      pricingModel: 'fixed',
      priceLimitNet: null,
    };

    expect(component.isPricingValid(component.createForm)).toBe(false);
    component.submitCreate();
    expect(facade['createAdminProject']).not.toHaveBeenCalled();

    component.createForm.priceLimitNet = 5000;
    component.submitCreate();
    expect(facade['createAdminProject']).toHaveBeenCalledWith(
      expect.objectContaining({ pricingModel: 'fixed', priceLimitNet: 5000 }),
    );
  });

  it('edit sends capped pricing', () => {
    component.editForm = { id: 'p1', name: 'Site', hourlyRateNet: 100, pricingModel: 'capped', priceLimitNet: 4800 };
    component.submitEdit();

    expect(facade['updateAdminProject']).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ pricingModel: 'capped', priceLimitNet: 4800 }),
    );
  });

  it('sends the values of number inputs (reported as strings) as numbers, incl. target hours', () => {
    const typed = <T>(value: string): T => value as unknown as T;

    component.createForm = {
      userId: 'u1',
      name: 'Site',
      hourlyRateNet: typed('95'),
      currency: 'EUR',
      pricingModel: 'capped',
      priceLimitNet: typed('4800'),
    };
    component.createTargetHoursInput = typed('40');
    component.submitCreate();

    expect(facade['createAdminProject']).toHaveBeenCalledWith(
      expect.objectContaining({ hourlyRateNet: 95, priceLimitNet: 4800, targetHours: 40 }),
    );

    component.editForm = { id: 'p1', name: 'Site', hourlyRateNet: typed('80'), pricingModel: 'hourly' };
    component.editTargetHoursInput = typed('');
    component.submitEdit();

    expect(facade['updateAdminProject']).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ hourlyRateNet: 80, targetHours: null, priceLimitNet: null }),
    );
  });
  it('formats the open amount in the amount currency of the item (billing currency), else the project currency', () => {
    const open = component.columns.find((column) => column.id === 'open');
    const value = (row: AdminProjectListItem) => String(open?.value?.(row));

    expect(value({ ...project('p1'), openBillableAmountNet: 10, amountCurrency: 'USD' })).toContain('$');
    expect(value({ ...project('p1'), openBillableAmountNet: 10 })).toContain('€');
  });

  it('create omits an untouched currency (customer currency) with its explicit rates and sends them with a chosen base', () => {
    component.createForm = { userId: 'u1', name: 'Site', hourlyRateNet: 100, pricingModel: 'hourly' };
    component.createHourlyRatePrices = [
      { currency: 'USD', amount: '110' },
      { currency: 'EUR', amount: '99' },
    ];
    component.createTravelPerKmPrices = [{ currency: 'USD', amount: '0.6' }];
    component.submitCreate();

    const payload = (facade['createAdminProject'] as jest.Mock).mock.calls[0][0];

    expect(payload).not.toHaveProperty('currency');
    // Without a base currency the rows cannot be checked against it: no explicit rates are sent.
    expect(payload).not.toHaveProperty('hourlyRatePrices');
    expect(payload).not.toHaveProperty('travelPricePerKmPrices');

    (facade['createAdminProject'] as jest.Mock).mockClear();
    component.createCurrency = 'CHF';
    component.createHourlyRatePrices = [
      { currency: 'CHF', amount: '95' },
      { currency: 'EUR', amount: '99' },
    ];
    component.createTravelPricePerKmInput = 0.5;
    component.submitCreate();

    expect(facade['createAdminProject']).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'CHF',
        hourlyRatePrices: [{ currency: 'EUR', amount: 99 }],
        travelPricePerKmNet: 0.5,
        travelPricePerKmPrices: [{ currency: 'USD', amount: 0.6 }],
      }),
    );
  });

  it('edit of a billed project keeps currency and hourly rates; travel rates follow the travel prices', () => {
    service.getById.mockReturnValue(
      of({
        ...project('p1'),
        pricingModel: 'hourly',
        priceLimitNet: null,
        currency: 'EUR',
        billingCurrency: 'USD',
        hourlyRatePrices: [{ currency: 'USD', amount: 120 }],
        travelPricePerKmNet: 0.5,
        travelPricePerKmPrices: [{ currency: 'USD', amount: 0.55 }],
        travelPricePerHourNet: null,
      }),
    );
    component.openEditModal(project('p1'));

    expect(component.editBillingCurrency).toBe('USD');
    expect(component.editHourlyRatePrices).toEqual([{ currency: 'USD', amount: '120' }]);

    component.editCurrency = 'CHF';
    component.submitEdit();

    const payload = (facade['updateAdminProject'] as jest.Mock).mock.calls[0][1];

    expect(payload).not.toHaveProperty('currency');
    expect(payload).not.toHaveProperty('hourlyRatePrices');
    expect(payload.travelPricePerKmPrices).toEqual([{ currency: 'USD', amount: 0.55 }]);
    expect(payload.travelPricePerHourPrices).toEqual([]);
  });

  it('edit of an unbilled project sends a changed currency and the hourly rates', () => {
    service.getById.mockReturnValue(
      of({ ...project('p1'), pricingModel: 'hourly', priceLimitNet: null, currency: 'EUR', billingCurrency: null }),
    );
    component.openEditModal(project('p1'));
    component.editCurrency = 'USD';
    component.editHourlyRatePrices = [{ currency: 'EUR', amount: '90' }];
    component.submitEdit();

    expect(facade['updateAdminProject']).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ currency: 'USD', hourlyRatePrices: [{ currency: 'EUR', amount: 90 }] }),
    );
  });

  it('switches the phone column between statistics and projects', () => {
    expect(component.activeTab()).toBe('statistics');
    component.onTabChange('projects');
    expect(component.activeTab()).toBe('projects');
    component.onTabChange('unknown');
    expect(component.activeTab()).toBe('projects');
  });
});
