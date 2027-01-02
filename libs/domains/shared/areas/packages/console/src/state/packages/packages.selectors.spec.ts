import { createTestPackage } from '../../testing/packages.testing';

import { INITIAL_PACKAGES_STATE } from './packages.reducer';
import { selectIsConfirming, selectPackages, selectPackagesError, selectUnconfirmedCount } from './packages.selectors';

describe('selectors of the packages', () => {
  it('count what an administrator should look at', () => {
    const packages = [createTestPackage(), createTestPackage({ needsConfirmation: true })];
    const state = { packages: { ...INITIAL_PACKAGES_STATE, packages } };

    expect(selectPackages(state)).toBe(packages);
    expect(selectUnconfirmedCount(state)).toBe(1);
    expect(selectIsConfirming(state)).toBe(false);
    expect(selectPackagesError(state)).toBeNull();
    expect(selectUnconfirmedCount({ packages: INITIAL_PACKAGES_STATE })).toBe(0);
  });
});
