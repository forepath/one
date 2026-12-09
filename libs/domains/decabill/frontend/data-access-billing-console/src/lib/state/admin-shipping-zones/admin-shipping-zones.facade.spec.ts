import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { Subject } from 'rxjs';

import {
  createAdminShippingZoneSuccess,
  deleteAdminShippingZone,
  deleteAdminShippingZoneFailure,
  loadAdminShippingZones,
  updateAdminShippingZone,
} from './admin-shipping-zones.actions';
import { AdminShippingZonesFacade, type AdminShippingZoneMutationResult } from './admin-shipping-zones.facade';
import { initialAdminShippingZonesState } from './admin-shipping-zones.reducer';

describe('AdminShippingZonesFacade', () => {
  let facade: AdminShippingZonesFacade;
  let store: MockStore;
  let actions$: Subject<unknown>;

  beforeEach(() => {
    actions$ = new Subject();
    TestBed.configureTestingModule({
      providers: [
        AdminShippingZonesFacade,
        provideMockActions(() => actions$),
        provideMockStore({ initialState: { adminShippingZones: initialAdminShippingZonesState } }),
      ],
    });
    facade = TestBed.inject(AdminShippingZonesFacade);
    store = TestBed.inject(MockStore);
    jest.spyOn(store, 'dispatch');
  });

  it('dispatches load, update and delete', () => {
    facade.load();
    facade.update('z1', { name: 'EU' } as never);
    facade.delete('z1');

    expect(store.dispatch).toHaveBeenCalledWith(loadAdminShippingZones());
    expect(store.dispatch).toHaveBeenCalledWith(updateAdminShippingZone({ id: 'z1', dto: { name: 'EU' } as never }));
    expect(store.dispatch).toHaveBeenCalledWith(deleteAdminShippingZone({ id: 'z1' }));
  });

  it('reports mutation results with their kind and error', () => {
    const results: AdminShippingZoneMutationResult[] = [];

    facade.mutated$.subscribe((result) => results.push(result));
    actions$.next(createAdminShippingZoneSuccess({ zone: { id: 'z1' } as never }));
    actions$.next(deleteAdminShippingZoneFailure({ error: 'nope' }));

    expect(results).toEqual([
      { kind: 'create', ok: true },
      { kind: 'delete', ok: false, error: 'nope' },
    ]);
  });
});
