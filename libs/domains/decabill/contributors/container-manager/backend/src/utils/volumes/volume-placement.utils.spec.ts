import type { PlacementNode } from '../../types/swarm-volumes.types';

import { brokenConstraint, defaultServer, matchesConstraint, volumeGroups } from './volume-placement.utils';

function node(itemId: string, overrides: Partial<PlacementNode> = {}): PlacementNode {
  return {
    itemId,
    role: 'worker',
    availability: 'active',
    state: 'ready',
    dockerNodeId: `docker-${itemId}`,
    facts: { hostname: itemId, os: 'linux', arch: 'x86_64', labels: { disk: 'ssd' }, engineLabels: {} },
    ...overrides,
  };
}

describe('volume-placement.utils', () => {
  it('compares rules as Docker does and says when it cannot tell', () => {
    const web = node('web');

    expect(matchesConstraint('node.role == worker', web)).toBe(true);
    expect(matchesConstraint('node.role!=worker', web)).toBe(false);
    expect(matchesConstraint('node.hostname==WEB', web)).toBe(true);
    expect(matchesConstraint('node.labels.disk==ssd', web)).toBe(true);
    expect(matchesConstraint('node.labels.zone!=a', web)).toBe(true);
    expect(matchesConstraint('node.platform.os==windows', web)).toBe(false);
    expect(matchesConstraint('node.hostname==web', node('web', { facts: null }))).toBeNull();
    expect(matchesConstraint('nonsense', web)).toBeNull();
    expect(brokenConstraint(['nonsense', 'node.role==manager'], web)).toBe('node.role==manager');
  });

  it('prefers a ready worker with few volumes and never a drained or leaving server', () => {
    const nodes = [
      node('manager', { role: 'manager' }),
      node('busy'),
      node('free'),
      node('new', { state: 'planned' }),
      node('drained', { availability: 'drain' }),
      node('leaving', { state: 'leaving' }),
    ];
    const load = new Map([['busy', 2]]);

    expect(defaultServer(nodes, [], load)).toBe('free');
    expect(defaultServer(nodes, ['node.role==manager'], load)).toBe('manager');
    expect(defaultServer(nodes, ['node.hostname==drained'], load)).toBeNull();
  });

  it('keeps volumes together that services connect, over several of them', () => {
    const uses = (...services: string[]) => ({ users: services.map((service) => ({ stack: 's', service })) });
    const [a, b, c, d] = [uses('x'), uses('y'), uses('x', 'y'), uses('z')];

    expect(volumeGroups([a, b, d, c])).toEqual([[d], [a, b, c]]);
  });
});
