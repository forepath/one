import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { SigningLiveAccess } from './signing-live.access';

describe('SigningLiveAccess', () => {
  const access = new SigningLiveAccess();
  const viewer = (...roles: string[]): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles,
    usesToken: false,
    hasScope: () => true,
  });

  it.each([
    ['admin', true],
    ['manager', false],
    ['user', false],
  ])('for the role %s answers %s', (role, expected) => {
    expect(access.canReadAll(viewer(role))).toBe(expected);
  });

  it('tells nobody else about a key', async () => {
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
