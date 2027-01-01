import {
  brokenConstraint,
  defaultServer,
  matchesConstraint,
  type PlacementNode,
  serviceStorage,
  volumeGroups,
  volumeIdentity,
  volumeIdOfPath,
} from './container-swarm-volume-plan.utils';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const DIR = `/var/lib/decabill/volumes/${ID}/mount`;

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

describe('placement', () => {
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

  it('gives a volume with a name of its own the same identity in every stack', () => {
    const mount = {
      kind: 'volume' as const,
      key: 'data',
      target: '/d',
      readOnly: false,
      path: null,
      volumeName: null as string | null,
      anonymous: false,
    };

    expect(volumeIdentity('shop', mount)).toEqual({ stackName: 'shop', key: 'data' });
    expect(volumeIdentity('shop', { ...mount, volumeName: 'shared' })).toEqual({ stackName: '', key: 'shared' });
  });
});

describe('services as Docker runs them', () => {
  const read = (mounts: unknown[], placement: string[] = [], extra: object = {}) =>
    serviceStorage(
      {
        Name: 'shop_db',
        Labels: { 'com.docker.stack.namespace': 'shop' },
        TaskTemplate: { ContainerSpec: { Mounts: mounts }, Placement: { Constraints: placement } },
        ...extra,
      },
      (path) => path === '/var/run/docker.sock',
      volumeIdOfPath,
    );
  const managed = {
    Type: 'volume',
    Source: `dcb_${ID.replaceAll('-', '')}`,
    VolumeOptions: { DriverConfig: { Name: 'local', Options: { type: 'none', o: 'bind', device: DIR } } },
  };
  const pin = `node.labels.io.decabill.volume.${ID} == 1`;

  it('knows its own volumes, and calls everything else with local data open', () => {
    expect(read([managed], [pin])).toEqual({ name: 'shop_db', stack: 'shop', volumeIds: [ID], open: false });
    expect(read([managed]).open).toBe(true);
    expect(read([managed], [pin], { UpdateConfig: { Order: 'start-first' } }).open).toBe(true);
    expect(read([{ ...managed, Source: 'other' }], [pin]).open).toBe(true);
    expect(read([{ Type: 'bind', Source: DIR }], [pin])).toMatchObject({ volumeIds: [ID], open: false });
    expect(read([{ Type: 'volume', Source: 'plain' }]).open).toBe(true);
    expect(read([{ Type: 'bind', Source: '/srv/x' }]).open).toBe(true);
  });

  it('leaves shared storage, system paths and read-only paths alone', () => {
    const nfs = { Type: 'volume', Source: 'n', VolumeOptions: { DriverConfig: { Options: { type: 'nfs4' } } } };

    expect(
      read([
        nfs,
        { Type: 'bind', Source: '/var/run/docker.sock' },
        { Type: 'bind', Source: '/etc/app.conf', ReadOnly: true },
        { Type: 'tmpfs', Target: '/tmp' },
      ]),
    ).toMatchObject({ volumeIds: [], open: false });
    expect(read([]).open).toBe(false);
    expect(serviceStorage(null, () => false, volumeIdOfPath)).toMatchObject({ volumeIds: [], open: false });
  });
});
