import { addressKindAllowed, toAddressOptions, toNetworkOptions } from './app-store-host-options.utils';

describe('app store host options', () => {
  it('labels Interconnect, private and public addresses', () => {
    const options = toAddressOptions([
      {
        address: '10.200.0.1',
        family: 'ipv4',
        interface: 'dic-0a1b2c3d',
        interfaceKind: 'wireguard',
        private: true,
        primary: false,
      },
      {
        address: '10.0.0.2',
        family: 'ipv4',
        interface: 'ens10',
        interfaceKind: 'physical',
        private: true,
        primary: false,
      },
      {
        address: '203.0.113.7',
        family: 'ipv4',
        interface: 'eth0',
        interfaceKind: 'physical',
        private: false,
        primary: true,
      },
    ]);

    expect(options.map((option) => [option.address, option.kind])).toEqual([
      ['10.200.0.1', 'interconnect'],
      ['10.0.0.2', 'private'],
      ['203.0.113.7', 'public'],
    ]);
    expect(addressKindAllowed('public', ['private', 'address'])).toBe(false);
    expect(addressKindAllowed('public', ['public', 'address'])).toBe(true);
    expect(addressKindAllowed('interconnect', ['address'])).toBe(true);
  });

  it('offers only user networks (no Docker, add-on or ingress networks)', () => {
    const network = (name: string, extra: object = {}) => ({
      id: name,
      name,
      driver: 'bridge',
      scope: 'local',
      internal: false,
      attachable: true,
      stack: null,
      builtin: false,
      subnets: [],
      gateways: [],
      composeProject: null,
      containerIds: [],
      owner: null,
      ...extra,
    });

    expect(
      toNetworkOptions([
        network('bridge', { builtin: true }),
        network('host', { builtin: true, driver: 'host' }),
        network('decabill-ingress'),
        network('as-pg_default', { owner: { module: 'application-store', label: 'Application Store', ref: 'x' } }),
        network('mine_default', { composeProject: 'mine' }),
        network('backend'),
        network('ingress', { builtin: true, driver: 'overlay', scope: 'swarm', attachable: false }),
        network('shop_internal', { driver: 'overlay', scope: 'swarm', attachable: false, stack: 'shop' }),
        network('swarm-shared', { builtin: true, driver: 'overlay', scope: 'swarm' }),
      ]).map((option) => [option.name, option.project]),
    ).toEqual([
      ['backend', null],
      ['mine_default', 'mine'],
      ['swarm-shared', null],
    ]);
  });
});
