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

import { VehicleAccidentFormComponent } from './vehicle-accident-form.component';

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

describe('VehicleAccidentFormComponent', () => {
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
      imports: [VehicleAccidentFormComponent],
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

    const fixture = TestBed.createComponent(VehicleAccidentFormComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    return fixture;
  }

  const has = (fixture: { nativeElement: HTMLElement }, selector: string) =>
    fixture.nativeElement.ownerDocument.querySelector(selector) !== null;
  const accident = (driverUserId: string | null) =>
    new BehaviorSubject({
      data: {
        id: 'a1',
        vehicleId: 'v1',
        accidentNumber: 'ACC-1',
        occurredAt: '2026-12-01T08:00:00Z',
        description: 'Dent',
        driverUserId,
        driverName: null,
        status: 'open',
        fault: 'unknown',
        otherParties: [],
        witnesses: [],
        attachments: [],
        currency: 'EUR',
      },
      loading: false,
      error: null,
    });

  it('without a preset: empty driver and driver fields shown', () => {
    const fixture = create();

    expect(fixture.componentInstance.driverLocked()).toBe(false);
    expect(fixture.componentInstance.form.driverUserId).toBe('');
    expect(has(fixture, '#vehicleAccidentDriverName')).toBe(true);
    expect(has(fixture, 'framework-vehicle-select')).toBe(true);
  });

  it('with a preset: new reports get the driver and the driver fields are hidden', () => {
    const fixture = create({ presetDriverUserId: 'u1', presetDriverName: 'Jane Doe' });
    const form = fixture.componentInstance;

    expect(form.driverLocked()).toBe(true);
    expect(form.form.driverUserId).toBe('u1');
    expect(has(fixture, '#vehicleAccidentDriverName')).toBe(false);
    expect(has(fixture, 'framework-vehicle-select')).toBe(true);

    form.form.vehicleId = 'v1';
    form.form.description = 'Dent';
    form.submit();

    expect(facade.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'createAccident',
        dto: expect.objectContaining({ vehicleId: 'v1', driverUserId: 'u1', driverName: 'Jane Doe' }),
      }),
    );
  });

  it('with a preset: an accident of the preset driver keeps the driver fields hidden', () => {
    const own = create({ presetDriverUserId: 'u1', accidentId: 'a1' }, { accident$: accident('u1') });

    expect(own.componentInstance.driverLocked()).toBe(true);
  });

  it('with a preset: an accident of another driver shows the driver fields', () => {
    const other = create({ presetDriverUserId: 'u1', accidentId: 'a1' }, { accident$: accident('u2') });

    expect(other.componentInstance.driverLocked()).toBe(false);
    expect(other.componentInstance.form.driverUserId).toBe('u2');
  });
});
