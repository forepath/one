import {
  chooseAddressPool,
  ipv4Overlap,
  isOwnSwarm,
  parseSwarmProbe,
  parseSwarmServices,
  parseSwarmState,
  probeProblem,
  recommendedManagers,
  stableContainerName,
  swarmWarnings,
  type SwarmHostStatus,
  type SwarmNodeFacts,
  keepsMajority,
  parseSwarmHostStatus,
  recoveryRefusal,
} from './container-swarm-state.utils';

const TASK = 'dnknz3rnj8z45rw4fql11cw3o';
const NODE_1 = 'nbl4cs7p7qqj1qsuy71vl6pmr';
const NODE_2 = 'zfgo8kzitv0wfalp1zaiumgg4';

function probe(info: Record<string, unknown>, rest = '') {
  return parseSwarmProbe(`@@info\n${JSON.stringify(info)}\n${rest}`);
}

describe('container-swarm-state.utils', () => {
  const node = (role: 'manager' | 'worker', state: SwarmNodeFacts['state'] = 'ready', ending = false) => ({
    role,
    state,
    availability: 'active' as const,
    ending,
  });

  it('reads the probe of a server', () => {
    const result = probe(
      { Swarm: { LocalNodeState: 'inactive' }, FirewallBackend: { Driver: 'iptables' } },
      '@@marker\n\n@@networks\nlocal 172.17.0.0/16 \nlocal \nswarm 10.210.0.0/24 \n@@routes\ndefault\n10.0.0.1\n172.17.0.0/16\n@@ports\ntcp 0.0.0.0:22\nudp *:4789\ntcp [::]:2377\ntcp 1.2.3.4:4789\n',
    );

    expect(result).toEqual({
      localState: 'inactive',
      nodeId: null,
      nodeAddress: null,
      clusterId: null,
      isManager: false,
      marker: null,
      markerNodeId: null,
      firewallBackend: 'iptables',
      liveRestore: false,
      cidrs: ['10.0.0.1', '172.17.0.0/16'],
      busyPorts: [2377, 4789],
    });
  });

  it('tells own swarms from foreign ones', () => {
    const active = { Swarm: { LocalNodeState: 'active', NodeID: NODE_1, NodeAddr: '10.200.0.1' } };
    const own = probe(active, `@@marker\ns1 ${NODE_1}\n`);

    expect(isOwnSwarm(own, 's1')).toBe(true);
    expect(isOwnSwarm(own)).toBe(true);
    expect(isOwnSwarm(own, 's2')).toBe(false);
    // Somebody left our swarm and created another one.
    expect(isOwnSwarm(probe(active, `@@marker\ns1 ${NODE_2}\n`), 's1')).toBe(false);
    expect(isOwnSwarm(probe(active, '@@marker\ns1\n'), 's1')).toBe(true);
    expect(isOwnSwarm(probe(active), 's1')).toBe(false);
    expect(probeProblem(probe(active), null)).toEqual({ reason: 'foreign_swarm' });
  });

  it('names what keeps a server from joining', () => {
    const inactive = { Swarm: { LocalNodeState: 'inactive' } };

    expect(probeProblem(probe(inactive), '10.210.0.0/16')).toBeNull();
    expect(probeProblem(probe({ ...inactive, FirewallBackend: { Driver: 'nftables+firewalld' } }), null)?.reason).toBe(
      'nftables_backend',
    );
    expect(probeProblem(probe({ ...inactive, LiveRestoreEnabled: true }), null)?.reason).toBe('live_restore');
    expect(probeProblem(probe(inactive, '@@ports\nudp 0.0.0.0:7946\n'), null)).toEqual({
      reason: 'ports_in_use',
      error: '7946',
    });
    expect(probeProblem(probe(inactive, '@@routes\n10.210.4.0/24\n'), '10.210.0.0/16')).toEqual({
      reason: 'address_conflict',
      error: '10.210.4.0/24',
    });
  });

  it('chooses an address pool nobody uses', () => {
    expect(chooseAddressPool(['10.200.0.0/16'])).toBe('10.210.0.0/16');
    expect(chooseAddressPool(['10.210.3.4', '10.211.0.0/16'])).toBe('10.212.0.0/16');
    expect(chooseAddressPool(['10.0.0.0/8', '172.31.9.0/24'])).toBe('172.30.0.0/16');
    expect(chooseAddressPool(['0.0.0.0/0'])).toBeNull();
    expect(ipv4Overlap('nonsense', '10.0.0.0/8')).toBe(false);
  });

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

  it('lists services with their tasks per node', () => {
    const [web, agent] = parseSwarmServices(
      [
        '@@services',
        JSON.stringify({
          ID: 'yiga87hdqkl4a7m2sgri3rtl2',
          Spec: {
            Name: 'shop_web',
            Labels: { 'com.docker.stack.namespace': 'shop' },
            Mode: { Replicated: { Replicas: 2 } },
            TaskTemplate: {
              ContainerSpec: { Image: 'nginx:1@sha256:abc' },
              Resources: { Limits: { NanoCPUs: 200000000, MemoryBytes: 67108864 } },
            },
          },
          Endpoint: { Ports: [{ Protocol: 'tcp', TargetPort: 80, PublishedPort: 8088 }] },
        }),
        JSON.stringify({ ID: 'a', Spec: { Name: 'agent', Mode: { Global: {} }, TaskTemplate: {} } }),
        '@@tasks',
        JSON.stringify({
          ID: 't1',
          Name: 'shop_web.1',
          Node: 'web-1',
          CurrentState: 'Running 5 minutes ago',
          DesiredState: 'Running',
          Error: '',
        }),
        JSON.stringify({
          ID: 't2',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Preparing 1 second ago',
          DesiredState: 'Running',
          Error: '',
        }),
        JSON.stringify({
          ID: 't3',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Failed 1 minute ago',
          DesiredState: 'Shutdown',
          Error: 'boom',
        }),
        JSON.stringify({
          ID: 't4',
          Name: 'shop_web.2',
          Node: 'twin',
          CurrentState: 'Shutdown 1 minute ago',
          DesiredState: 'Shutdown',
          Error: '',
        }),
        '@@nodes',
        JSON.stringify({ ID: NODE_1, Hostname: 'web-1' }),
        JSON.stringify({ ID: NODE_2, Hostname: 'twin' }),
        JSON.stringify({ ID: 'other', Hostname: 'twin' }),
      ].join('\n'),
    ).reverse();

    expect(web).toMatchObject({
      name: 'shop_web',
      stack: 'shop',
      image: 'nginx:1',
      mode: 'replicated',
      replicas: 2,
      running: 1,
      ports: [{ protocol: 'tcp', target: 80, published: 8088 }],
      limits: { cpus: 0.2, memoryBytes: 67108864, pids: null },
    });
    expect(web.tasks.map((task) => [task.id, task.dockerNodeId, task.state, task.since])).toEqual([
      ['t1', NODE_1, 'running', '5 minutes ago'],
      ['t2', null, 'preparing', '1 second ago'],
      ['t3', null, 'failed', '1 minute ago'],
    ]);
    expect(agent).toMatchObject({ mode: 'global', stack: null, replicas: 0, tasks: [] });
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
