import {
  addressDeleteCommand,
  forwardingCommand,
  linkStateCommand,
  routeDeleteCommand,
} from './network-commands.utils';

describe('commands', () => {
  it('remove addresses and routes, also when they are gone already', () => {
    expect(addressDeleteCommand({ interface: 'eth0', address: '203.0.113.99/32', family: 'ipv4' })).toBe(
      'ip addr del 203.0.113.99/32 dev eth0 2> /dev/null || true',
    );
    expect(
      routeDeleteCommand({ destination: 'fd00::/8', gateway: null, interface: 'eth1', metric: 0, family: 'ipv6' }),
    ).toBe('ip route del fd00::/8 dev eth1 metric 0 2> /dev/null || true');
  });

  it('switch forwarding per family', () => {
    expect(forwardingCommand('ipv4', true)).toBe('sysctl -qw net.ipv4.ip_forward=1');
    expect(forwardingCommand('ipv6', false)).toBe('sysctl -qw net.ipv6.conf.all.forwarding=0');
  });

  it('bring interfaces up and down', () => {
    expect(linkStateCommand('enp7s0', 'down')).toBe('ip link set dev enp7s0 down');
  });
});
