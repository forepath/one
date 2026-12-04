import {
  loadVehicleResource,
  loadVehicleResourceFailure,
  loadVehicleResourceSuccess,
  runVehicleMutation,
  runVehicleMutationFailure,
  runVehicleMutationSuccess,
  setVehicleViewTenant,
} from './vehicles.actions';
import { initialVehiclesState, VEHICLE_MUTATION_RELOADS, vehiclesReducer } from './vehicles.reducer';

describe('vehiclesReducer', () => {
  it('tracks the last request and the loading state of a resource', () => {
    const loading = vehiclesReducer(initialVehiclesState, loadVehicleResource({ request: { key: 'list' } as never }));

    expect(loading.resources.list?.loading).toBe(true);

    const loaded = vehiclesReducer(loading, loadVehicleResourceSuccess({ key: 'list', data: [] as never }));

    expect(loaded.resources.list).toEqual({ data: [], loading: false, error: null, loaded: true });
    expect(
      vehiclesReducer(loading, loadVehicleResourceFailure({ key: 'list', error: 'boom' })).resources.list?.error,
    ).toBe('boom');
  });

  it('keeps data visible on silent reloads', () => {
    const loaded = vehiclesReducer(
      vehiclesReducer(initialVehiclesState, loadVehicleResource({ request: { key: 'summary' } as never })),
      loadVehicleResourceSuccess({ key: 'summary', data: { vehicles: 1 } as never }),
    );
    const silent = vehiclesReducer(loaded, loadVehicleResource({ request: { key: 'summary' } as never, silent: true }));

    expect(silent.resources.summary?.data).toEqual({ vehicles: 1 });
    expect(silent.resources.summary?.loading).toBe(false);
  });

  it('stores the viewed tenant and the mutation lifecycle', () => {
    expect(vehiclesReducer(initialVehiclesState, setVehicleViewTenant({ viewTenantId: ' all ' })).viewTenantId).toBe(
      'all',
    );
    expect(vehiclesReducer(initialVehiclesState, setVehicleViewTenant({ viewTenantId: '' })).viewTenantId).toBeNull();

    const running = vehiclesReducer(
      initialVehiclesState,
      runVehicleMutation({ mutation: { kind: 'voidTrip', id: 't1', reason: 'x' } as never }),
    );

    expect(running.mutating).toBe(true);
    expect(vehiclesReducer(running, runVehicleMutationFailure({ kind: 'voidTrip', error: 'x' })).mutationError).toBe(
      'x',
    );
    expect(
      vehiclesReducer(running, runVehicleMutationSuccess({ kind: 'voidTrip', result: null })).lastMutation?.kind,
    ).toBe('voidTrip');
  });

  it('reloads the figures that a mutation changes', () => {
    expect(VEHICLE_MUTATION_RELOADS.createTrip).toEqual(expect.arrayContaining(['summary', 'maintenanceItems']));
    expect(VEHICLE_MUTATION_RELOADS.voidFuel).toEqual(expect.arrayContaining(['summary']));
    expect(VEHICLE_MUTATION_RELOADS.createLicenceCheck).toEqual(['drivers', 'licenceChecks', 'summary']);
  });
});
