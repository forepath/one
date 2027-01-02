import {
  type DesiredNetwork,
  type DesiredMember,
  type DesiredLink,
  type HostDesiredStateInput,
} from '../types/interconnect-desired-state.types';

import { HOST_PUBLIC_KEY, PEER_PUBLIC_KEY } from './interconnect-detect.testing';
export const NET = 'aaaaaaaa-0000-4000-8000-000000000001';
export const NET_B = 'aaaaaaaa-0000-4000-8000-000000000002';
export const KEY_3 = 'q1yG4k3C3Y0r3gUzJXDGfXzq5O1l8nQn5p0JmJfQe1Y=';
export const KEY_X = 'mF2s1F3b3m0yK7zq2xY6m3qP8dVq6nXx8wq1r9t5a2E=';
export const network: DesiredNetwork = {
  id: NET,
  ipv4Cidr: '10.200.3.0/24',
  ipv6Cidr: 'fd12:3456:789a:1::/64',
  mode: 'static',
  defaultPolicy: 'allow',
  mtu: null,
  asn: null,
  ospfArea: '0.0.0.0',
  bfd: false,
};

export function member(id: string, overrides: Partial<DesiredMember>): DesiredMember {
  return {
    id,
    networkId: NET,
    kind: 'server',
    role: 'member',
    itemId: `item-${id}`,
    ipv4Address: '10.200.3.1',
    ipv6Address: null,
    publicKey: HOST_PUBLIC_KEY,
    status: 'active',
    ...overrides,
  };
}

export function link(id: string, a: string, b: string, overrides: Partial<DesiredLink> = {}): DesiredLink {
  return {
    id,
    networkId: NET,
    peeringId: null,
    memberAId: a,
    memberBId: b,
    transport: 'wireguard',
    underlay: 'public',
    endpointA: `203.0.113.${a.length + 9}`,
    endpointB: '203.0.113.20',
    portA: 51820,
    portB: 51821,
    interfaceName: `dic-${id.padEnd(8, '0')}`,
    vni: null,
    greKey: null,
    pskEnabled: false,
    ...overrides,
  };
}

// Hub h (item-h), spoke s (item-s), gateway g (item-g) announcing 10.30.0.0/24, external x.
export const members: DesiredMember[] = [
  member('h', { role: 'hub', ipv4Address: '10.200.3.1', ipv6Address: 'fd12:3456:789a:1::1' }),
  member('s', { ipv4Address: '10.200.3.2', publicKey: PEER_PUBLIC_KEY }),
  member('g', { role: 'gateway', ipv4Address: '10.200.3.3', publicKey: KEY_3 }),
  member('x', { kind: 'external', itemId: null, ipv4Address: '10.200.3.4', publicKey: KEY_X }),
];
export const links: DesiredLink[] = [
  link('a1', 'h', 's', { endpointA: '203.0.113.10', endpointB: '203.0.113.20' }),
  link('a2', 'g', 'h', {
    transport: 'vxlan',
    underlay: 'private',
    endpointA: '10.0.0.3',
    endpointB: '10.0.0.2',
    portA: 51830,
    portB: 51830,
    vni: 4242,
    underlayMtu: 1450,
  }),
  link('a3', 'h', 'x', { endpointA: '203.0.113.10', endpointB: null, portB: null }),
];
export const baseInput: Omit<HostDesiredStateInput, 'itemId'> = {
  networks: [network],
  members,
  links,
  subnets: [{ id: 'sub1', networkId: NET, memberId: 'g', cidr: '10.30.0.0/24', metric: 100, interface: 'enp7s0' }],
  policyRules: [
    {
      networkId: NET,
      action: 'deny',
      protocol: 'tcp',
      portFrom: 22,
      portTo: 22,
      sourceKind: 'member',
      sourceRef: 'x',
      destinationKind: 'any',
      destinationRef: null,
      comment: 'no ssh',
    },
    {
      networkId: NET,
      action: 'allow',
      protocol: 'any',
      portFrom: null,
      portTo: null,
      sourceKind: 'member',
      sourceRef: 'gone',
      destinationKind: 'any',
      destinationRef: null,
      comment: '',
    },
  ],
};
