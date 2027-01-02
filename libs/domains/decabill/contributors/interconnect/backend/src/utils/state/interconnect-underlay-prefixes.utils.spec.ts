import { unreachableSubnets } from './interconnect-underlay-prefixes.utils';
describe('interconnect-underlay-prefixes.utils', () => {
  it('finds announced subnets the server has no route to', () => {
    const subnets = [{ cidr: '10.30.0.0/24' }, { cidr: '10.40.0.0/24' }, { cidr: '10.50.0.0/16' }];

    expect(
      unreachableSubnets(subnets, [
        { destination: 'default', device: 'eth0' },
        { destination: '0.0.0.0/0', device: 'eth0' },
        { destination: '10.30.0.0/16', device: 'enp7s0' },
        { destination: '10.40.0.0/24', device: 'dic-a1000000' },
        { destination: '10.50.0.7', device: 'docker0' },
      ]),
    ).toEqual([{ cidr: '10.40.0.0/24' }]);
  });
});
