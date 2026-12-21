import { TestBed } from '@angular/core/testing';
import {
  AdminAccountingService,
  AdminCostCentersService,
  AdminInventoryService,
  AdminProjectsService,
  AdminSupplierInvoicesService,
  AdminVehiclesService,
  type VehicleTrip,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { VehicleTripFormComponent } from './vehicle-trip-form.component';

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

describe('VehicleTripFormComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  let facade: Record<string, unknown> & { mutate: jest.Mock };

  function create(inputs: Record<string, unknown> = {}, resources: Record<string, unknown> = {}) {
    facade = facadeStub({
      viewTenantId$: new BehaviorSubject<string | null>(null),
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      lastMutation$: new BehaviorSubject<unknown>(null),
      ...resources,
    }) as typeof facade;
    TestBed.configureTestingModule({
      imports: [VehicleTripFormComponent],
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

    const fixture = TestBed.createComponent(VehicleTripFormComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return fixture;
  }

  const has = (fixture: { nativeElement: HTMLElement }, selector: string) =>
    fixture.nativeElement.ownerDocument.querySelector(selector) !== null;
  const trip = (driverUserId: string | null) =>
    ({
      id: 't1',
      vehicleId: 'v1',
      licensePlate: 'M-AB 1',
      tripType: 'private',
      startedAt: '2026-12-01T08:00:00Z',
      endedAt: '2026-12-01T09:00:00Z',
      startOdometerKm: 100,
      endOdometerKm: 120,
      driverUserId,
      driverName: null,
      waypoints: [],
      projectId: null,
      billable: false,
      locked: false,
    }) as unknown as VehicleTrip;

  it('without a preset: empty driver, driver fields and vehicle picker shown', () => {
    const fixture = create();

    expect(fixture.componentInstance.driverLocked()).toBe(false);
    expect(fixture.componentInstance.form.driverUserId).toBe('');
    expect(has(fixture, '[data-testid="vehicle-trip-driver-card"]')).toBe(true);
    expect(has(fixture, '[data-testid="vehicle-trip-vehicle"]')).toBe(true);
  });

  it('with a preset: new trips get the driver, driver fields hidden, vehicle still chosen in the form', () => {
    const fixture = create({ presetDriverUserId: 'u1', presetDriverName: 'Jane Doe' });
    const form = fixture.componentInstance;

    expect(form.driverLocked()).toBe(true);
    expect(form.form.driverUserId).toBe('u1');
    expect(form.form.driverName).toBe('Jane Doe');
    expect(has(fixture, '[data-testid="vehicle-trip-driver-card"]')).toBe(false);
    expect(has(fixture, '[data-testid="vehicle-trip-vehicle"]')).toBe(true);

    form.form.vehicleId = 'v1';
    form.form.endedAt = form.form.startedAt;
    form.form.endOdometerKm = 10;
    form.submit();

    expect(facade.mutate).toHaveBeenCalledWith({
      kind: 'createTrip',
      dto: expect.objectContaining({ vehicleId: 'v1', driverUserId: 'u1', driverName: 'Jane Doe' }),
    });
  });

  it('with a preset: editing a trip of the preset driver keeps the fields hidden', () => {
    const own = create({ presetDriverUserId: 'u1', trip: trip('u1') });

    expect(own.componentInstance.driverLocked()).toBe(true);
    expect(own.componentInstance.form.driverUserId).toBe('u1');
  });

  it('with a preset: editing a trip of another driver shows the driver fields', () => {
    const other = create({ presetDriverUserId: 'u1', trip: trip('u2') });

    expect(other.componentInstance.driverLocked()).toBe(false);
    expect(other.componentInstance.form.driverUserId).toBe('u2');
    expect(has(other, '[data-testid="vehicle-trip-driver-card"]')).toBe(true);
  });

  it('toasts the saved trip after its own submit closed the dialog', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const last = facade['lastMutation$'] as BehaviorSubject<unknown>;

    last.next({ kind: 'createTrip', result: {} });
    fixture.detectChanges();
    expect(notify.success).not.toHaveBeenCalled();

    component.submitted.set(true);
    last.next({ kind: 'createTrip', result: {} });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(component.open()).toBe(false);
  });
});
