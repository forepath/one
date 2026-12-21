import { TestBed } from '@angular/core/testing';
import {
  AdminAccountingService,
  AdminInventoryService,
  AdminProjectsService,
  AdminSupplierInvoicesService,
  AdminVehiclesService,
  VehiclesFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { VehicleTripFormComponent } from '../vehicle-trip-form/vehicle-trip-form.component';

import { VehicleTripsListComponent } from './vehicle-trips-list.component';

/** Service stub: every method answers an empty page. */
const anyService = () =>
  new Proxy({} as Record<string, jest.Mock>, {
    get: (target, key: string) => (target[key] ??= jest.fn(() => of({ items: [], total: 0 }))),
  });
/** Facade stub: streams answer an empty resource, methods are mocks. */
const facadeStub = (values: Record<string, unknown>) =>
  new Proxy(values as Record<string, unknown> & { load: jest.Mock }, {
    get: (target, key: string) =>
      (target[key] ??= key.endsWith('$')
        ? new BehaviorSubject({ data: null, loading: false, error: null })
        : jest.fn()),
  });

describe('VehicleTripsListComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  let facade: Record<string, unknown> & { load: jest.Mock };

  function create(inputs: Record<string, unknown> = {}) {
    facade = facadeStub({
      viewTenantId$: new BehaviorSubject<string | null>(null),
      trips$: new BehaviorSubject({ data: { items: [], total: 0 }, loading: false, error: null }),
      mutating$: new BehaviorSubject(false),
      mutationError$: new BehaviorSubject<string | null>(null),
      lastMutation$: new BehaviorSubject<unknown>(null),
    });
    TestBed.configureTestingModule({
      imports: [VehicleTripsListComponent],
      providers: [
        { provide: VehiclesFacade, useValue: facade },
        { provide: AdminVehiclesService, useValue: anyService() },
        { provide: AdminProjectsService, useValue: anyService() },
        { provide: AdminSupplierInvoicesService, useValue: anyService() },
        { provide: AdminAccountingService, useValue: anyService() },
        { provide: AdminInventoryService, useValue: anyService() },
        { provide: AuthService, useValue: { listUsers: jest.fn(() => of([])) } },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(VehicleTripsListComponent);

    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);

    fixture.detectChanges();

    return fixture;
  }

  const lastParams = () => facade.load.mock.calls.filter(([request]) => request.key === 'trips').pop()?.[0].params;
  const tripForm = (fixture: ReturnType<typeof create>) =>
    fixture.debugElement.query((el) => el.componentInstance instanceof VehicleTripFormComponent)
      .componentInstance as VehicleTripFormComponent;

  it('loads all trips without a driver filter and no driver preset by default', () => {
    const fixture = create();

    expect(lastParams()).toEqual(expect.objectContaining({ driverUserId: undefined, offset: 0 }));
    expect(tripForm(fixture).presetDriverUserId()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="vehicle-trips-import"]')).not.toBeNull();
  });

  it('filters by the driver and presets the driver of new trips', () => {
    const fixture = create({ driverUserId: 'u1', driverName: 'Jane Doe' });

    expect(lastParams()).toEqual(expect.objectContaining({ driverUserId: 'u1', vehicleId: undefined }));
    expect(tripForm(fixture).presetDriverUserId()).toBe('u1');
    expect(tripForm(fixture).presetDriverName()).toBe('Jane Doe');
    // GPX imports name no driver account: not offered for a fixed driver.
    expect(fixture.nativeElement.querySelector('[data-testid="vehicle-trips-import"]')).toBeNull();
  });
});
