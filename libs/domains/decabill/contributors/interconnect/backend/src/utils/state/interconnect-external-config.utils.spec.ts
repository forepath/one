import { network, members, links, link, baseInput } from '../../testing/interconnect-desired-state.testing';

import { computeExternalPeerConfig } from './interconnect-external-config.utils';
describe('interconnect-external-config.utils', () => {
  it('computes the external member configuration without overlapping AllowedIPs', () => {
    const config = computeExternalPeerConfig({
      memberId: 'x',
      networks: [network],
      members,
      links: [...links, link('a5', 'g', 'x', { endpointA: '203.0.113.30', endpointB: null, portA: 51822 })],
      subnets: baseInput.subnets,
    });

    expect(config?.addresses).toEqual(['10.200.3.4/32']);
    expect(config?.peers).toEqual([
      expect.objectContaining({
        memberId: 'h',
        endpoint: '203.0.113.10:51820',
        allowedIps: ['10.200.3.0/24', 'fd12:3456:789a:1::/64'],
      }),
      expect.objectContaining({
        memberId: 'g',
        endpoint: '203.0.113.30:51822',
        allowedIps: ['10.200.3.3/32', '10.30.0.0/24'],
      }),
    ]);
    expect(computeExternalPeerConfig({ ...baseInput, links, memberId: 'h' })).toBeNull();
  });
});
