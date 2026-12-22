import { TestBed } from '@angular/core/testing';
import {
  AdminAccountingService,
  AdminCostCentersService,
  AdminInventoryService,
  AdminProjectsService,
  AdminSupplierInvoicesService,
  AdminVehiclesService,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { VehicleAccidentFormComponent } from '../vehicle-accident-form/vehicle-accident-form.component';

import { VehicleAccidentsListComponent } from './vehicle-accidents-list.component';

/** Service stub: every method answers `value` (an empty page by default). */
const anyService = (value: unknown = { items: [], total: 0 }) =>
  new Proxy({} as Record<string, jest.Mock>, {
    get: (target, key: string) => (target[key] ??= jest.fn(() => of(value))),
  });
/** Facade stub: streams answer an empty resource, methods are mocks. */
const facadeStub = (values: Record<string, unknown>) =>
  new Proxy(values as Record<string, unknown> & { load: jest.Mock }, {
    get: (target, key: string) =>
      (target[key] ??= key.endsWith('$')
        ? new BehaviorSubject({ data: null, loading: false, error: null })
        : jest.fn()),
  });

describe('VehicleAccidentsListComponent', () => {
  let facade: Record<string, unknown> & { load: jest.Mock };
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };

  function create(inputs: Record<string, unknown> = {}) {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    facade = facadeStub({
      viewTenantId$: new BehaviorSubject<string | null>(null),
      accidents$: new BehaviorSubject({ data: { items: [], total: 0 }, loading: false, error: null }),
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      lastMutation$: new BehaviorSubject<unknown>(null),
    });
    TestBed.configureTestingModule({
      imports: [VehicleAccidentsListComponent],
      providers: [
        { provide: VehiclesFacade, useValue: facade },
        { provide: AdminVehiclesService, useValue: anyService() },
        { provide: AdminProjectsService, useValue: anyService() },
        { provide: AdminSupplierInvoicesService, useValue: anyService() },
        { provide: AdminAccountingService, useValue: anyService() },
        { provide: AdminCostCentersService, useValue: anyService([]) },
        { provide: AdminInventoryService, useValue: anyService() },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])) } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(VehicleAccidentsListComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  const lastParams = () => facade.load.mock.calls.filter(([request]) => request.key === 'accidents').pop()?.[0].params;
  const form = (fixture: ReturnType<typeof create>) =>
    fixture.debugElement.query((el) => el.componentInstance instanceof VehicleAccidentFormComponent)
      .componentInstance as VehicleAccidentFormComponent;

  it('loads all entries without a driver filter and no driver preset by default', () => {
    const fixture = create();

    expect(lastParams()).toEqual(expect.objectContaining({ driverUserId: undefined, offset: 0 }));
    expect(form(fixture).presetDriverUserId()).toBeNull();
  });

  it('filters by the driver and presets the driver of new entries', () => {
    const fixture = create({ driverUserId: 'u1', driverName: 'Jane Doe' });

    expect(lastParams()).toEqual(expect.objectContaining({ driverUserId: 'u1', vehicleId: undefined }));
    expect(form(fixture).presetDriverUserId()).toBe('u1');
    expect(form(fixture).presetDriverName()).toBe('Jane Doe');
  });

  const accident = { id: 'a1', accidentNumber: 'ACC-1', status: 'reported' } as never;
  const stream = (key: string) => facade[key] as BehaviorSubject<unknown>;

  it('toasts the result of a row-menu status step (success and failure)', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.onRowAction(accident, 'advance');
    expect(facade['mutate']).toHaveBeenCalledWith(expect.objectContaining({ kind: 'updateAccident', id: 'a1' }));
    stream('lastMutation$').next({ kind: 'updateAccident', result: {} });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);

    component.onRowAction(accident, 'advance');
    stream('mutationError$').next('Boom');
    fixture.detectChanges();
    expect(notify.error).toHaveBeenCalledWith('Boom');
  });

  it('does not toast accident saves it did not start (the form handles those)', () => {
    const fixture = create();

    stream('lastMutation$').next({ kind: 'updateAccident', result: {} });
    stream('mutationError$').next('Boom');
    fixture.detectChanges();
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('toasts a confirmed delete and shows no page-level error alert', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.onRowAction(accident, 'delete');
    component.runDelete();
    stream('lastMutation$').next({ kind: 'deleteAccident', result: null });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(component.confirmDeleteOpen()).toBe(false);
    expect(fixture.nativeElement.querySelector(':scope > fpc-alert')).toBeNull();
  });
});
