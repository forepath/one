import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { DocumentAuthoringLiveAccess } from './document-authoring-live.access';

describe('DocumentAuthoringLiveAccess', () => {
  const access = new DocumentAuthoringLiveAccess();
  const viewer = (role: string, scopes?: string[]): LiveViewer => ({
    userId: 'u1',
    scopeKey: 'default',
    roles: [role],
    usesToken: scopes !== undefined,
    hasScope: (scope) => scopes === undefined || scopes.includes(scope),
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
