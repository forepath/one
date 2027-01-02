import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { FilesLiveAccess } from './files-live.access';

describe('FilesLiveAccess', () => {
  const access = new FilesLiveAccess();
  const viewer = (...roles: string[]): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles,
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

  it('tells nobody else about a file', async () => {
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
