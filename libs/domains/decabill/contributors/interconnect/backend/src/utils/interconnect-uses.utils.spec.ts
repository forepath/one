import { network, NETWORK_ID, USER_ID } from '../testing/interconnect-rows.testing';

import { portKey, samePolicy, sameUse, toInfo } from './interconnect-uses.utils';

describe('interconnect-uses.utils', () => {
  const use = {
    networkId: NETWORK_ID,
    label: 'Shop',
    memberIds: ['m1', 'm2'],
    ports: [{ protocol: 'tcp' as const, portFrom: 1, portTo: 2 }],
  };

  it('shows other add-ons only the main data of a network', () => {
    expect(toInfo(network())).toEqual({
      id: NETWORK_ID,
      userId: USER_ID,
      name: 'office',
      ipv4Cidr: '10.200.0.0/24',
    });
  });

  it('compares uses without the order of the members', () => {
    const reordered = { ...use, memberIds: ['m2', 'm1'] };

    expect(portKey(use.ports[0])).toBe('tcp:1-2');
    expect(sameUse(use, reordered)).toBe(true);
    expect(sameUse(use, { ...use, label: 'Other' })).toBe(false);
    expect(samePolicy(use, { ...use, label: 'Other' })).toBe(true);
    expect(samePolicy(use, { ...use, ports: [] })).toBe(false);
  });
});
