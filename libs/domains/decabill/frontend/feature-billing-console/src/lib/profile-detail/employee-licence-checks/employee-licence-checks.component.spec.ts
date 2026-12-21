import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminVehiclesService, VehiclesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of } from 'rxjs';

import { EmployeeLicenceChecksComponent } from './employee-licence-checks.component';

jest.mock('../../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../../billing-country-default').withOptionalCountry,
}));

describe('EmployeeLicenceChecksComponent', () => {
  let facade: Record<string, unknown> & { mutate: jest.Mock; clearMutation: jest.Mock };
  let lastMutation: BehaviorSubject<{ kind: string } | null>;
  let vehicles: Record<string, jest.Mock>;
  let component: EmployeeLicenceChecksComponent;

  beforeEach(() => {
    lastMutation = new BehaviorSubject<{ kind: string } | null>(null);
    facade = {
      lastMutation$: lastMutation,
      mutating$: of(false),
      mutationError$: of(null),
      mutate: jest.fn(),
      clearMutation: jest.fn(),
    };
    vehicles = { listLicenceChecks: jest.fn().mockReturnValue(of({ items: [], total: 0 })) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VehiclesFacade, useValue: facade },
        { provide: AdminVehiclesService, useValue: vehicles },
      ],
    });
    const fixture = TestBed.createComponent(EmployeeLicenceChecksComponent);

    fixture.componentRef.setInput('driverUserId', 'u9');
    fixture.componentRef.setInput('driverName', 'Mia Staff');
    component = fixture.componentInstance;
  });

  it('lists and records checks for the employee as driver', () => {
    component.load({ limit: 25, offset: 0 }).subscribe();
    expect(vehicles['listLicenceChecks']).toHaveBeenCalledWith({ limit: 25, offset: 0, driverUserId: 'u9' });
    expect(component.driver()).toEqual(expect.objectContaining({ driverUserId: 'u9', driverName: 'Mia Staff' }));

    component.openForm();
    expect(component.formOpen()).toBe(true);
  });

  it('deletes a check after confirmation and closes on success', () => {
    component.onRowAction({ id: 'lc1' } as never, 'delete');
    expect(component.confirmDeleteOpen()).toBe(true);
    expect(facade.mutate).not.toHaveBeenCalled();

    component.runDelete();
    expect(facade.mutate).toHaveBeenCalledWith({ kind: 'deleteLicenceCheck', id: 'lc1' });

    lastMutation.next({ kind: 'deleteLicenceCheck' });
    TestBed.flushEffects();
    expect(component.confirmDeleteOpen()).toBe(false);
  });
});
