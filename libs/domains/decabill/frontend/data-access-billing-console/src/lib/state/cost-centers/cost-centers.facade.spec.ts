import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { loadCostCenterResource, runCostCenterMutation, setCostCenterViewTenant } from './cost-centers.actions';
import { CostCentersFacade } from './cost-centers.facade';
import { initialCostCentersState } from './cost-centers.reducer';

describe('CostCentersFacade', () => {
  let facade: CostCentersFacade;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [CostCentersFacade, provideMockStore({ initialState: { costCenters: initialCostCentersState } })],
    });
    facade = TestBed.inject(CostCentersFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('dispatches loads, mutations and tenant switches', () => {
    facade.load({ key: 'statistics', params: { from: '2026-01-01', to: '2026-03-31' } });
    facade.mutate({ kind: 'delete', id: 'c' });
    facade.setViewTenant('all');

    expect(store.dispatch).toHaveBeenCalledWith(
      loadCostCenterResource({ request: { key: 'statistics', params: { from: '2026-01-01', to: '2026-03-31' } } }),
    );
    expect(store.dispatch).toHaveBeenCalledWith(runCostCenterMutation({ mutation: { kind: 'delete', id: 'c' } }));
    expect(store.dispatch).toHaveBeenCalledWith(setCostCenterViewTenant({ viewTenantId: 'all' }));
  });

  it('exposes an empty resource before the first load', (done) => {
    facade.summary$.subscribe((resource) => {
      expect(resource).toEqual({ data: null, loading: false, error: null, loaded: false });
      done();
    });
  });
});
