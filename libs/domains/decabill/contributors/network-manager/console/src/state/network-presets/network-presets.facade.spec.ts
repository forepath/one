import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  changeNetworkPreset,
  clearNetworkPresets,
  dismissNetworkPresetOutcome,
  enterNetworkPresets,
  loadNetworkPresets,
} from './network-presets.actions';
import { NetworkPresetsFacade } from './network-presets.facade';

describe('NetworkPresetsFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [NetworkPresetsFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(NetworkPresetsFacade);

    facade.enter('ips', true);
    facade.refresh();
    facade.change({ type: 'delete', presetId: 'p' });
    facade.dismissOutcome();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterNetworkPresets({ kind: 'ips', adminMode: true }),
      loadNetworkPresets({}),
      changeNetworkPreset({ change: { type: 'delete', presetId: 'p' } }),
      dismissNetworkPresetOutcome(),
      clearNetworkPresets(),
    ]);
  });
});
