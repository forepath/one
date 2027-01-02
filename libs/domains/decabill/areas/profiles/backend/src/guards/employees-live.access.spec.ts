import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { EmployeesLiveAccess } from './employees-live.access';

describe('EmployeesLiveAccess', () => {
  const access = new EmployeesLiveAccess();
  const viewer = (role: string): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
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

  it('tells nobody else', async () => {
    await expect(access.readersOf()).resolves.toEqual(new Map());
  });
});
