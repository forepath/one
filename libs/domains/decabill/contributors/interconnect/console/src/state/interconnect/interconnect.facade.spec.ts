import { TestBed } from '@angular/core/testing';
import { provideState, provideStore, Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';

import { INTERCONNECT_FEATURE_KEY } from '../../constants/interconnect.constants';
import { LIST, NETWORK_ID } from '../../testing/interconnect.testing';

import * as actions from './interconnect.actions';
import { InterconnectFacade } from './interconnect.facade';
import { interconnectReducer } from './interconnect.reducer';

describe('InterconnectFacade', () => {
  let facade: InterconnectFacade;
  let store: Store;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideStore(), provideState(INTERCONNECT_FEATURE_KEY, interconnectReducer), InterconnectFacade],
    });
    facade = TestBed.inject(InterconnectFacade);
    store = TestBed.inject(Store);
  });

  it('reads the list from the store', async () => {
    store.dispatch(actions.loadInterconnectNetworksSuccess({ list: LIST }));

    await expect(firstValueFrom(facade.networks$)).resolves.toEqual(LIST.items);
    await expect(firstValueFrom(facade.limits$)).resolves.toEqual(LIST.limits);
    await expect(firstValueFrom(facade.pending$)).resolves.toBeNull();
  });

  it('turns every command into its action', () => {
    const dispatch = jest.spyOn(store, 'dispatch').mockImplementation();
    const mutation = { type: 'deleteNetwork', networkId: NETWORK_ID } as const;

    facade.enterNetworks(true, { limit: 200 });
    facade.reloadNetworks({ userId: 'user-1' });
    facade.openNetwork(NETWORK_ID, true);
    facade.reloadNetwork();
    facade.closeNetwork();
    facade.loadSection('policy');
    facade.enterService('sub-1', 'item-1', false);
    facade.reloadService();
    facade.leaveService();
    facade.mutate(mutation);
    facade.mutate({ type: 'serviceRetry' }, 'service');
    facade.dismissFeedback();
    facade.clear();

    expect((dispatch.mock.calls as unknown[][]).map(([action]) => action)).toEqual([
      actions.enterInterconnectNetworks({ adminMode: true, query: { limit: 200 } }),
      actions.loadInterconnectNetworks({ query: { userId: 'user-1' } }),
      actions.openInterconnectNetwork({ networkId: NETWORK_ID, adminMode: true }),
      actions.loadInterconnectNetwork({}),
      actions.closeInterconnectNetwork(),
      actions.loadInterconnectSection({ section: 'policy' }),
      actions.enterInterconnectService({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false }),
      actions.loadInterconnectServiceOverview({}),
      actions.leaveInterconnectService(),
      actions.runInterconnectMutation({ mutation, context: 'network' }),
      actions.runInterconnectMutation({ mutation: { type: 'serviceRetry' }, context: 'service' }),
      actions.clearInterconnectFeedback(),
      actions.clearInterconnect(),
    ]);
  });
});
