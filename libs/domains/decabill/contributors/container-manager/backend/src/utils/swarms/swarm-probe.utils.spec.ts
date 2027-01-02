import { isOwnSwarm, parseSwarmProbe, probeProblem } from './swarm-probe.utils';

const NODE_1 = 'nbl4cs7p7qqj1qsuy71vl6pmr';
const NODE_2 = 'zfgo8kzitv0wfalp1zaiumgg4';

function probe(info: Record<string, unknown>, rest = '') {
  return parseSwarmProbe(`@@info\n${JSON.stringify(info)}\n${rest}`);
}

describe('swarm-probe.utils', () => {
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
});
