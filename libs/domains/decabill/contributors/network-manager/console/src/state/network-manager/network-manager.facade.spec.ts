import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  applyNetworkChange,
  clearNetworkChangeNotice,
  clearNetworkManager,
  enterNetworkManager,
  loadNetworkOverview,
  runNetworkTooling,
  selectNetworkView,
} from './network-manager.actions';
import { NetworkManagerFacade } from './network-manager.facade';

describe('NetworkManagerFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [NetworkManagerFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(NetworkManagerFacade);

    facade.enter('sub', 'item', true);
    facade.refresh();
    facade.select({ type: 'routes' });
    facade.installTooling();
    facade.apply({ type: 'deleteRule', ruleId: 'r' });
    facade.dismissNotice();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterNetworkManager({ subscriptionId: 'sub', itemId: 'item', adminMode: true }),
      loadNetworkOverview({}),
      selectNetworkView({ ref: { type: 'routes' } }),
      runNetworkTooling(),
      applyNetworkChange({ change: { type: 'deleteRule', ruleId: 'r' } }),
      clearNetworkChangeNotice(),
      clearNetworkManager(),
    ]);
  });
});
