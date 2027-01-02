import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { SigningKeysActions } from './signing-keys.actions';
import { SigningKeysFacade } from './signing-keys.facade';
import { INITIAL_SIGNING_KEYS_STATE } from './signing-keys.reducer';

describe('SigningKeysFacade', () => {
  it('shows the state and turns every call into its action', () => {
    TestBed.configureTestingModule({
      providers: [
        SigningKeysFacade,
        provideMockStore({ initialState: { signingKeys: { ...INITIAL_SIGNING_KEYS_STATE, total: 3 } } }),
      ],
    });
    const facade = TestBed.inject(SigningKeysFacade);
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');

    expect(facade.total()).toBe(3);
    expect(facade.isRotating()).toBe(false);
    facade.loadKeys({ limit: 25 });
    facade.reloadKeys();
    facade.rotatePlatformKey();
    facade.downloadRootCertificates();
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      SigningKeysActions.loadKeys({ query: { limit: 25 } }),
      SigningKeysActions.reloadKeys(),
      SigningKeysActions.rotatePlatformKey(),
      SigningKeysActions.downloadRootCertificates(),
    ]);
  });
});
