import {
  loadCostCenterResource,
  loadCostCenterResourceFailure,
  loadCostCenterResourceSuccess,
  runCostCenterMutation,
  runCostCenterMutationFailure,
  runCostCenterMutationSuccess,
  setCostCenterViewTenant,
} from './cost-centers.actions';
import { COST_CENTER_MUTATION_RELOADS, costCentersReducer, initialCostCentersState } from './cost-centers.reducer';

describe('costCentersReducer', () => {
  it('tracks the last request and the loading state of a resource', () => {
    const loading = costCentersReducer(
      initialCostCentersState,
      loadCostCenterResource({ request: { key: 'list', params: { from: '2026-01-01' } } }),
    );

    expect(loading.requests.list).toEqual({ key: 'list', params: { from: '2026-01-01' } });
    expect(loading.resources.list?.loading).toBe(true);

    const loaded = costCentersReducer(loading, loadCostCenterResourceSuccess({ key: 'list', data: [] }));

    expect(loaded.resources.list).toEqual({ data: [], loading: false, error: null, loaded: true });
    expect(
      costCentersReducer(loading, loadCostCenterResourceFailure({ key: 'list', error: 'boom' })).resources.list?.error,
    ).toBe('boom');
  });

  it('drops stale detail data when another cost center is requested', () => {
    const first = costCentersReducer(
      costCentersReducer(initialCostCentersState, loadCostCenterResource({ request: { key: 'detail', id: 'a' } })),
      loadCostCenterResourceSuccess({ key: 'detail', data: { id: 'a' } }),
    );
    const second = costCentersReducer(first, loadCostCenterResource({ request: { key: 'detail', id: 'b' } }));

    expect(second.resources.detail?.data).toBeNull();
  });

  it('keeps data visible on silent reloads', () => {
    const loaded = costCentersReducer(
      costCentersReducer(initialCostCentersState, loadCostCenterResource({ request: { key: 'allocationKeys' } })),
      loadCostCenterResourceSuccess({ key: 'allocationKeys', data: [{ id: 'k' }] }),
    );
    const silent = costCentersReducer(
      loaded,
      loadCostCenterResource({ request: { key: 'allocationKeys' }, silent: true }),
    );

    expect(silent.resources.allocationKeys?.data).toEqual([{ id: 'k' }]);
    expect(silent.resources.allocationKeys?.loading).toBe(false);
  });

  it('stores the viewed tenant and the mutation lifecycle', () => {
    expect(
      costCentersReducer(initialCostCentersState, setCostCenterViewTenant({ viewTenantId: ' all ' })).viewTenantId,
    ).toBe('all');
    expect(
      costCentersReducer(initialCostCentersState, setCostCenterViewTenant({ viewTenantId: '' })).viewTenantId,
    ).toBeNull();

    const running = costCentersReducer(initialCostCentersState, runCostCenterMutation({ mutation: { kind: 'sync' } }));

    expect(running.mutating).toBe(true);
    expect(
      costCentersReducer(running, runCostCenterMutationSuccess({ kind: 'sync', result: null })).lastMutation,
    ).toEqual({
      kind: 'sync',
      result: null,
    });
    expect(costCentersReducer(running, runCostCenterMutationFailure({ kind: 'sync', error: 'x' })).mutationError).toBe(
      'x',
    );
  });

  it('reloads the figures after bookings change', () => {
    expect(COST_CENTER_MUTATION_RELOADS.reallocate).toEqual(
      expect.arrayContaining(['bookings', 'statistics', 'summary']),
    );
    expect(COST_CENTER_MUTATION_RELOADS.runAllocation).toEqual(expect.arrayContaining(['allocationRuns', 'bookings']));
  });
});
