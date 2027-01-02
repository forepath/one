import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  assignNetworkPreset,
  chooseNetworkPresetCustomer,
  closeNetworkPresetServices,
  dismissNetworkPresetServicesOutcome,
  openNetworkPresetServices,
  resumeNetworkPresetRollout,
} from './network-preset-services.actions';
import { NetworkPresetServicesFacade } from './network-preset-services.facade';

describe('NetworkPresetServicesFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [NetworkPresetServicesFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(NetworkPresetServicesFacade);

    facade.open('p', true);
    facade.chooseCustomer('u');
    facade.assign([]);
    facade.resume();
    facade.dismissOutcome();
    facade.close();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      openNetworkPresetServices({ presetId: 'p', adminMode: true }),
      chooseNetworkPresetCustomer({ userId: 'u' }),
      assignNetworkPreset({ services: [] }),
      resumeNetworkPresetRollout(),
      dismissNetworkPresetServicesOutcome(),
      closeNetworkPresetServices(),
    ]);
  });
});
