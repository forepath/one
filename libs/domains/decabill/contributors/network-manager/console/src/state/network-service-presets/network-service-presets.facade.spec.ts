import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  changeNetworkServicePreset,
  clearNetworkServicePresets,
  dismissNetworkServicePresetOutcome,
  enterNetworkServicePresets,
} from './network-service-presets.actions';
import { NetworkServicePresetsFacade } from './network-service-presets.facade';

describe('NetworkServicePresetsFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [NetworkServicePresetsFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(NetworkServicePresetsFacade);
    const ref = { subscriptionId: 'sub', itemId: 'item', adminMode: true };

    facade.enter(ref, 'ips');
    facade.change({ type: 'attach', presetId: 'p' });
    facade.dismissOutcome();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterNetworkServicePresets({ ref, kind: 'ips' }),
      changeNetworkServicePreset({ change: { type: 'attach', presetId: 'p' } }),
      dismissNetworkServicePresetOutcome(),
      clearNetworkServicePresets(),
    ]);
  });
});
