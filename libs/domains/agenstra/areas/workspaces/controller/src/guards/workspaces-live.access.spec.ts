import type { LiveDefinition, LiveViewer, LiveWatch } from '@forepath/shared/backend/util-live';
import { deliver } from '@forepath/shared/backend/util-live';

import { WORKSPACES_LIVE } from '../constants/workspaces-live.constants';

import { WorkspacesLiveAccess } from './workspaces-live.access';

describe('WorkspacesLiveAccess', () => {
  const listReaders = jest.fn(
    async (ids: readonly string[]) =>
      new Map([...Object.entries({ w1: ['creator', 'member'], w2: ['somebody'] })].filter(([id]) => ids.includes(id))),
  );
  const access = new WorkspacesLiveAccess({ get: () => ({ listReaders }) } as never);
  const viewer = (userId: string, role = 'user', usesToken = false): LiveViewer => ({
    userId,
    roles: [role],
    usesToken,
    scopeKey: 'instance',
    hasScope: () => true,
  });
  const watch = (person: LiveViewer) => ({
    viewer: person,
    watches: [{ area: 'workspaces' }] as LiveWatch[],
    readsAll: new Set(access.canReadAll(person) ? ['workspaces'] : []),
  });
  const find = () => ({ definition: WORKSPACES_LIVE as LiveDefinition, access }) as never;
  const people = [
    viewer('staff', 'admin'),
    viewer('staff-2', 'manager'),
    viewer('staff', 'admin', true),
    viewer('creator'),
    viewer('member'),
    viewer('stranger'),
  ].map(watch);

  it.each([
    ['admin', false, true],
    ['manager', false, true],
    ['admin', true, false],
    ['user', false, false],
  ])('for the role %s with an access token %s answers %s', (role, usesToken, expected) => {
    expect(access.canReadAll(viewer('u1', role, usesToken))).toBe(expected);
  });

  it('only tells people about workspaces that they may see', async () => {
    const changes = ['w1', 'w2'].map((id) => ({ area: 'workspaces', id, action: 'updated' as const }));
    const notices = await deliver(changes, people, find);

    expect(
      people.map((person) => [
        `${person.viewer.userId}${person.viewer.usesToken ? ' (token)' : ''}`,
        (notices.get(person) ?? []).map(({ id }) => id),
      ]),
    ).toEqual([
      ['staff', ['w1', 'w2']],
      ['staff-2', ['w1', 'w2']],
      ['staff (token)', []],
      ['creator', ['w1']],
      ['member', ['w1']],
      ['stranger', []],
    ]);
  });

  it('tells those who could see a deleted workspace, and nobody about changes without an id', async () => {
    const deleted = { area: 'workspaces', id: 'w3', action: 'deleted' as const, userIds: ['member'] };
    const unclear = { area: 'workspaces', action: 'updated' as const };

    expect([...(await deliver([deleted], people, find)).keys()].map((person) => person.viewer.userId)).toEqual([
      'staff',
      'staff-2',
      'member',
    ]);
    expect([...(await deliver([unclear], people, find)).keys()].map((person) => person.viewer.userId)).toEqual([
      'staff',
      'staff-2',
    ]);
  });
});
