import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { createTestPackage } from '../../testing/packages.testing';

import { PackagesActions } from './packages.actions';
import { PackagesFacade } from './packages.facade';
import { INITIAL_PACKAGES_STATE } from './packages.reducer';

describe('PackagesFacade', () => {
  it('shows the state and turns every call into its action', () => {
    const packages = [createTestPackage({ needsConfirmation: true })];

    TestBed.configureTestingModule({
      providers: [
        PackagesFacade,
        provideMockStore({ initialState: { packages: { ...INITIAL_PACKAGES_STATE, packages } } }),
      ],
    });
    const facade = TestBed.inject(PackagesFacade);
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');

    expect(facade.packages()).toBe(packages);
    expect(facade.unconfirmedCount()).toBe(1);
    expect(facade.isConfirming()).toBe(false);
    expect(facade.error()).toBeNull();

    facade.loadPackages();
    facade.confirmPackage('abc');

    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      PackagesActions.loadPackages(),
      PackagesActions.confirmPackage({ checksum: 'abc' }),
    ]);
  });
});
