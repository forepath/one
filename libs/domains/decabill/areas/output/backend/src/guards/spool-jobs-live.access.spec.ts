import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { SpoolJobsLiveAccess } from './spool-jobs-live.access';

describe('SpoolJobsLiveAccess', () => {
  const access = new SpoolJobsLiveAccess();
  const viewer = (role: string, usesToken = false): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
    usesToken,
    hasScope: () => true,
  });

  it.each([
    ['admin', true],
    ['manager', true],
    ['user', false],
  ])('for the role %s answers %s', (role, expected) => {
    expect(access.canReadAll(viewer(role))).toBe(expected);
  });

  it('tells no token and nobody else', async () => {
    expect(access.canReadAll(viewer('admin', true))).toBe(false);
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
