import { detectOutput, findInterconnect } from '../testing/network-detect.testing';

import { parseNetworkHostState } from './detect/host-state.utils';
import { buildRouteList, resolveRouteOwner, routeMatches } from './network-route-list.utils';

describe('list of routes', () => {
  it('shows routes of another module as its own, except the ones added by hand', () => {
    const route = (destination: string, device: string, gateway: string | null = null) => ({
      destination,
      device,
      gateway,
      metric: null,
      protocol: 'boot',
      scope: null,
      family: 'ipv4' as const,
    });
    const state = {
      ...parseNetworkHostState(detectOutput()),
      routes: [
        route('default', 'eth0', '172.31.1.1'),
        route('10.200.0.0/24', 'dic-44e4df8b'),
        route('10.201.0.0/24', 'dic-44e4df8b', '10.200.0.2'),
      ],
    };
    const spec = { destination: '10.201.0.0/24', gateway: '10.200.0.2', interface: 'dic-44e4df8b' };
    const list = buildRouteList(
      state,
      [{ id: 'r1', kind: 'route', spec: { ...spec, metric: null, family: 'ipv4' } }],
      findInterconnect,
    );

    expect(list.map((entry) => [entry.managed, entry.owner?.module ?? null])).toEqual([
      [false, null],
      [false, 'interconnect'],
      [true, null],
    ]);

    const owner = (input: Partial<typeof spec> & { destination: string }) =>
      resolveRouteOwner(
        { gateway: null, interface: null, metric: null, family: 'ipv4', ...input },
        state,
        findInterconnect,
      )?.module ?? null;

    expect(owner({ destination: '10.9.0.0/16', interface: 'dic-44e4df8b' })).toBe('interconnect');
    expect(owner({ destination: '10.9.0.0/16', gateway: '10.200.0.7' })).toBe('interconnect');
    expect(owner({ destination: '10.201.0.0/24', interface: 'eth0' })).toBe('interconnect');
    expect(owner({ destination: '10.9.0.0/16', gateway: '172.31.1.1' })).toBeNull();
    expect(owner({ destination: '10.9.0.0/16', interface: 'eth0' })).toBeNull();
  });

  it('matches host routes without a /32 suffix', () => {
    expect(
      routeMatches(
        { destination: '198.51.100.7/32', gateway: null, interface: 'eth0', metric: null, family: 'ipv4' },
        {
          destination: '198.51.100.7',
          gateway: null,
          device: 'eth0',
          metric: null,
          protocol: 'boot',
          scope: 'link',
          family: 'ipv4',
        },
      ),
    ).toBe(true);
  });
});
