import { TestBed } from '@angular/core/testing';
import { provideState, provideStore, Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';

import { INTERCONNECT_LOOKUPS_FEATURE_KEY } from '../../constants/interconnect-lookups.constants';
import { LIST } from '../../testing/interconnect.testing';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectLookupSuccess,
  loadInterconnectOwners,
} from './interconnect-lookups.actions';
import { InterconnectLookupsFacade } from './interconnect-lookups.facade';
import { interconnectLookupsReducer } from './interconnect-lookups.reducer';

describe('InterconnectLookupsFacade', () => {
  let facade: InterconnectLookupsFacade;
  let store: Store;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideStore(),
        provideState(INTERCONNECT_LOOKUPS_FEATURE_KEY, interconnectLookupsReducer),
        InterconnectLookupsFacade,
      ],
    });
    facade = TestBed.inject(InterconnectLookupsFacade);
    store = TestBed.inject(Store);
  });

  it('reads the answers from the store', async () => {
    store.dispatch(loadInterconnectLookupSuccess({ lookup: 'networks', data: LIST }));

    await expect(firstValueFrom(facade.networks$)).resolves.toMatchObject({ data: LIST, loading: false });
  });

  it('turns every command into its action', () => {
    const dispatch = jest.spyOn(store, 'dispatch').mockImplementation();

    facade.load({ kind: 'networks' });
    facade.clear('networks');
    facade.loadOwners(['user-1']);

    expect((dispatch.mock.calls as unknown[][]).map(([action]) => action)).toEqual([
      loadInterconnectLookup({ request: { kind: 'networks' } }),
      clearInterconnectLookup({ lookup: 'networks' }),
      loadInterconnectOwners({ userIds: ['user-1'] }),
    ]);
  });
});
