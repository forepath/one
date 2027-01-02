import { SWARM_PROBE_SCRIPT } from '../../constants/swarm-scripts.constants';

import {
  overlayMtuOption,
  swarmInitScript,
  swarmJoinScript,
  swarmLeaveScript,
  swarmNetworksScript,
  swarmTokenScript,
} from './swarm-setup-scripts.utils';

const SWARM = '11111111-1111-4111-8111-111111111111';

describe('swarm-setup-scripts.utils', () => {
  it('binds a new swarm to the Interconnect address and refuses hosts in a swarm', () => {
    const script = swarmInitScript({ swarmId: SWARM, address: '10.200.0.1', pool: '10.210.0.0/16', mtu: 1370 });

    expect(script).toContain(
      'docker swarm init --advertise-addr 10.200.0.1 --listen-addr 10.200.0.1:2377 --data-path-addr 10.200.0.1 --default-addr-pool 10.210.0.0/16 --default-addr-pool-mask-length 24',
    );
    expect(script.indexOf('exit 43')).toBeLessThan(script.indexOf('docker swarm init'));
    // No wildcard inside a set: nftables 1.0.2 (Ubuntu 22.04) refuses it.
    expect(script).not.toMatch(/\{[^{}\n]*"dic-\*"/);
    const rules = ['iifname "dic-*" accept', 'iifname "lo" accept', 'udp dport 4789 drop'].map((rule) =>
      script.indexOf(rule),
    );

    expect(rules[0]).toBeGreaterThan(0);
    expect([...rules].sort((a, b) => a - b)).toEqual(rules);
    expect(script).toContain('com.docker.network.driver.mtu=1370 docker_gwbridge');
  });

  it('joins with the token from stdin only', () => {
    const script = swarmJoinScript({ swarmId: SWARM, address: '10.200.0.2', managerAddress: '10.200.0.1', mtu: 1370 });

    expect(script.startsWith('IFS= read -r T\n')).toBe(true);
    expect(script).toContain('docker swarm join --token "$T"');
    expect(script).toContain(' 10.200.0.1:2377 ');
    expect(swarmTokenScript('manager')).toBe('docker swarm join-token -q manager');
  });

  it('adds the overhead Docker takes off again to the MTU option', () => {
    expect(overlayMtuOption(1370)).toBe(1420);
    expect(swarmNetworksScript(1370)).toContain('--ingress --opt com.docker.network.driver.mtu=1420 ingress');
  });

  it('only leaves the swarm Decabill created', () => {
    const script = swarmLeaveScript(SWARM);

    expect(script.indexOf(`[ "$M" = ${SWARM} ] || exit 0`)).toBeLessThan(script.indexOf('docker swarm leave'));
    expect(SWARM_PROBE_SCRIPT).not.toContain('docker swarm');
  });

  it('keeps volumes locked on a server that leaves', () => {
    const script = swarmLeaveScript(SWARM);

    // Once more after the program ended: it may have opened one meanwhile.
    expect(script.match(/rm -f \/var\/lib\/decabill\/volumes\/\*\/mount/g)).toHaveLength(2);
    expect(script).not.toMatch(/rm -rf \/var\/lib\/decabill\/volumes/);
  });
});
