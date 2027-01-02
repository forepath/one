import type { SwarmHostStatus, SwarmNodeFacts } from '../../types/swarm-state.types';

import { keepsMajority, recommendedManagers, recoveryRefusal, swarmWarnings } from './swarm-managers.utils';

describe('swarm-managers.utils', () => {
  const node = (role: 'manager' | 'worker', state: SwarmNodeFacts['state'] = 'ready', ending = false) => ({
    role,
    state,
    availability: 'active' as const,
    ending,
  });

  it('warns about managers', () => {
    expect(swarmWarnings([node('manager')])).toEqual([]);
    expect(swarmWarnings([node('manager'), node('worker')])).toEqual(['single_manager']);
    expect(swarmWarnings([node('manager'), node('manager')])).toEqual(['even_managers']);
    expect(swarmWarnings([node('manager'), node('manager'), node('manager')])).toEqual([]);
    expect(swarmWarnings([node('manager'), node('manager'), node('manager', 'unreachable')])).toEqual([
      'majority_at_risk',
    ]);
    expect(swarmWarnings([node('manager'), node('manager', 'unreachable'), node('manager', 'unreachable')])).toEqual([
      'majority_lost',
    ]);
    expect(swarmWarnings([node('manager', 'ready', true), node('worker')])).toEqual([
      'single_manager',
      'last_manager_ending',
    ]);
    expect([1, 2, 3, 6, 7, 20].map(recommendedManagers)).toEqual([1, 1, 3, 3, 5, 5]);
  });

  it('only says what is wrong while the swarm cannot be managed', () => {
    const nodes = [node('manager'), node('worker')];

    expect(swarmWarnings(nodes, 'unreachable')).toEqual(['no_manager']);
    expect(swarmWarnings([{ ...node('manager'), reason: 'no_majority' }, node('worker')], 'unreachable')).toEqual([
      'majority_lost',
    ]);
    expect(swarmWarnings(nodes, 'recovering')).toEqual([]);
  });

  it('tells managers that are still missing after a recovery from a lost majority', () => {
    const former = { ...node('manager', 'unreachable'), reason: 'rejoin_pending' as const };

    expect(swarmWarnings([node('manager'), former, node('worker')])).toEqual(['managers_rejoining']);
    expect(swarmWarnings([node('manager'), former, former])).toEqual(['managers_rejoining']);
    // The others count as always.
    expect(swarmWarnings([node('manager'), node('manager', 'unreachable'), former])).toEqual([
      'managers_rejoining',
      'majority_lost',
    ]);
  });

  it('knows whether the managers can decide without one of them', () => {
    const managers = (...certain: boolean[]) => certain.map((entry, index) => ({ id: String(index), certain: entry }));

    expect(keepsMajority(managers(true), '0')).toBe(false);
    expect(keepsMajority(managers(true, true), '0')).toBe(true);
    expect(keepsMajority(managers(true, true, false), '0')).toBe(false);
    expect(keepsMajority(managers(true, true, false), '2')).toBe(true);
    expect(keepsMajority(managers(true, true, true, true, false), '0')).toBe(true);
  });

  it('allows a recovery only when the majority is lost for good', () => {
    const host = (id: string, isManager = true, hasLeader = false, managers = [id]): SwarmHostStatus => ({
      own: true,
      nodeId: id,
      isManager,
      hasLeader,
      managers,
    });

    expect(recoveryRefusal([], ['a'])).toBe('no_manager');
    expect(recoveryRefusal([host('b', false)], ['a'])).toBe('no_manager');
    expect(recoveryRefusal([{ ...host('a'), own: false }], ['a'])).toBe('no_manager');
    expect(recoveryRefusal([host('a', true, true)], ['a', 'b', 'c'])).toBe('working');
    expect(recoveryRefusal([host('a'), host('b')], ['a', 'b', 'c'])).toBe('enough_managers');
    expect(recoveryRefusal([host('a')], ['a', 'b', 'c'])).toBeNull();
    expect(recoveryRefusal([host('a'), host('b')], ['a', 'b', 'c', 'd', 'e'])).toBeNull();
    // Docker counts two more managers than Decabill.
    expect(recoveryRefusal([host('a', true, false, ['a', 'c', 'd']), host('b')], ['a', 'b'])).toBeNull();
    // The only manager waits for a vote nobody gives any more.
    expect(recoveryRefusal([host('a'), host('b', false)], ['a'])).toBeNull();
  });
});
