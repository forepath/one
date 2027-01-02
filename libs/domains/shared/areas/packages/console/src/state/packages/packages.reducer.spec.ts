import { createTestPackage } from '../../testing/packages.testing';

import { PackagesActions } from './packages.actions';
import { INITIAL_PACKAGES_STATE, packagesReducer } from './packages.reducer';

describe('packagesReducer', () => {
  const packages = [createTestPackage()];

  it('keeps what is shown when loading fails, and forgets the error with the next success', () => {
    const loaded = packagesReducer(INITIAL_PACKAGES_STATE, PackagesActions.loadPackagesSuccess({ packages }));
    const failed = packagesReducer(loaded, PackagesActions.loadPackagesFailure({ error: 'offline' }));

    expect(failed).toMatchObject({ packages, error: 'offline' });
    expect(packagesReducer(failed, PackagesActions.loadPackagesSuccess({ packages })).error).toBeNull();
  });

  it('knows while a package is being confirmed', () => {
    const confirming = packagesReducer(INITIAL_PACKAGES_STATE, PackagesActions.confirmPackage({ checksum: 'abc' }));

    expect(confirming.isConfirming).toBe(true);
    expect(packagesReducer(confirming, PackagesActions.confirmPackageSuccess()).isConfirming).toBe(false);
    expect(packagesReducer(confirming, PackagesActions.confirmPackageFailure({ error: 'no' }))).toMatchObject({
      isConfirming: false,
      error: null,
    });
  });
});
