import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import { changeNetworkIps, clearNetworkIps, dismissNetworkIpsOutcome, enterNetworkIps } from './network-ips.actions';
import { NetworkIpsFacade } from './network-ips.facade';

describe('NetworkIpsFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [NetworkIpsFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(NetworkIpsFacade);
    const ref = { subscriptionId: 'sub', itemId: 'item', adminMode: true };

    facade.enter(ref);
    facade.change({ type: 'disable' });
    facade.dismissOutcome();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterNetworkIps({ ref }),
      changeNetworkIps({ change: { type: 'disable' } }),
      dismissNetworkIpsOutcome(),
      clearNetworkIps(),
    ]);
  });
});
