import { parseSwarmHostStatus, parseSwarmState, stableContainerName } from './swarm-state.utils';

const TASK = 'dnknz3rnj8z45rw4fql11cw3o';
const NODE_1 = 'nbl4cs7p7qqj1qsuy71vl6pmr';
const NODE_2 = 'zfgo8kzitv0wfalp1zaiumgg4';

describe('swarm-state.utils', () => {
  it('reads the state a manager reports', () => {
    const node = (id: string, extra: object) =>
      JSON.stringify({
        ID: id,
        Description: { Hostname: `h-${id[0]}` },
        Status: { State: 'ready', Addr: '0.0.0.0' },
        ...extra,
      });
    const state = parseSwarmState(
      [
        '@@nodes',
        node(NODE_1, {
          Spec: { Role: 'manager', Availability: 'active' },
          ManagerStatus: { Leader: true, Reachability: 'reachable', Addr: '10.200.0.1:2377' },
        }),
        node(NODE_2, {
          Spec: { Role: 'worker', Availability: 'drain' },
          Status: { State: 'down', Addr: '10.200.0.2' },
        }),
        '@@tasks',
        `${NODE_1} 3`,
        `${NODE_2} 0`,
        '@@ports',
        'null',
        '[{"Protocol":"tcp","TargetPort":80,"PublishedPort":8088,"PublishMode":"ingress"}]',
        '@@stacks',
        '<no value>',
        'shop',
        '@@stopped',
        'shop_db',
        '@@forgotten',
        'svc1',
      ].join('\n'),
    );

    expect(state.nodes).toEqual([
      {
        dockerNodeId: NODE_1,
        hostname: 'h-n',
        facts: { hostname: 'h-n', os: '', arch: '', labels: {}, engineLabels: {} },
        address: '10.200.0.1',
        role: 'manager',
        availability: 'active',
        ready: true,
        leader: true,
        voter: true,
        tasks: 3,
      },
      {
        dockerNodeId: NODE_2,
        hostname: 'h-z',
        facts: { hostname: 'h-z', os: '', arch: '', labels: {}, engineLabels: {} },
        address: '10.200.0.2',
        role: 'worker',
        availability: 'drain',
        ready: false,
        leader: false,
        voter: false,
        tasks: 0,
      },
    ]);
    expect(state.ports).toEqual([{ protocol: 'tcp', port: 8088 }]);
    expect(state.stacks).toEqual(['shop']);
    expect(state.stopped).toEqual(['shop_db']);
    expect(state.forgotten).toEqual(['svc1']);
  });

  it('reads what a server says about its swarm', () => {
    const id = '5f0c8b1e-3a74-4c5d-9b7e-0a1b2c3d4e5f';
    const status = (swarm: object, marker: string, leader = '') =>
      parseSwarmHostStatus(`@@swarm\n${JSON.stringify(swarm)}\n@@marker\n${marker}\n@@leader\n${leader}`, id);
    const swarm = {
      LocalNodeState: 'active',
      NodeID: NODE_1,
      ControlAvailable: true,
      RemoteManagers: [{ NodeID: NODE_1 }, { NodeID: NODE_2 }],
    };

    expect(status(swarm, `${id} ${NODE_1}`, 'yes')).toEqual({
      own: true,
      nodeId: NODE_1,
      isManager: true,
      hasLeader: true,
      managers: [NODE_1, NODE_2],
    });
    expect(status(swarm, `${id} ${NODE_2}`).own).toBe(false);
    expect(status({ LocalNodeState: 'inactive', NodeID: '', RemoteManagers: null }, '')).toMatchObject({
      own: false,
      isManager: false,
      hasLeader: false,
      managers: [],
    });
  });

  it('gives containers of a swarm a stable name', () => {
    expect(stableContainerName(`shop_web.2.${TASK}`)).toBe('shop_web.2');
    expect(stableContainerName(`agent.${NODE_1}.${TASK}`)).toBe('agent');
    expect(stableContainerName('shop-web-1')).toBe('shop-web-1');
    expect(stableContainerName('a.b.c')).toBe('a.b.c');
  });
});
