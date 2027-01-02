import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { SuppliersLiveAccess } from './suppliers-live.access';

describe('SuppliersLiveAccess', () => {
  const access = new SuppliersLiveAccess();
  const viewer = (role: string): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
    usesToken: false,
    hasScope: () => true,
  });

  it.each([
    ['admin', true],
    ['manager', true],
    ['user', false],
  ])('for the role %s answers %s', (role, expected) => {
    expect(access.canReadAll(viewer(role))).toBe(expected);
  });

  it('tells nobody else', async () => {
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
