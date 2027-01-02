import { SHARED_CONSOLE_PACKAGES } from '@forepath/shared/shared/util-contributor-contract';

import { SHARED_MODULES } from './shared-modules';

describe('shared modules', () => {
  it('contain everything that packages expect from a console', () => {
    expect(Object.keys(SHARED_MODULES)).toEqual(expect.arrayContaining([...SHARED_CONSOLE_PACKAGES]));
    expect(Object.values(SHARED_MODULES).every((module) => Object.keys(module as object).length > 0)).toBe(true);
  });
});
