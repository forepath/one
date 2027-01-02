import { type HostLinkState, type HostDesiredState, type HostFrrState } from '../types/interconnect-host-state.types';

import { PEER_PUBLIC_KEY } from './interconnect-detect.testing';
export const PEER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';

export const wgLink: HostLinkState = {
  linkId: 'l1',
  networkId: 'n1',
  peeringId: null,
  memberId: 'm1',
  peerMemberId: 'm2',
  interfaceName: 'dic-0a1b2c3d',
  transport: 'wireguard',
  underlay: 'private',
  mtu: 1390,
  listenPort: 51820,
  local: '10.0.0.2',
  remote: '10.0.0.3',
  remotePort: 51821,
  vni: null,
  greKey: null,
  pskEnabled: true,
  wireguard: {
    publicKey: PEER_PUBLIC_KEY,
    endpoint: '10.0.0.3:51821',
    allowedIps: ['10.200.3.2/32', '10.30.0.0/24'],
    keepalive: 25,
  },
};
export const vxlanLink: HostLinkState = {
  ...wgLink,
  linkId: 'l2',
  interfaceName: 'dic-4e5f6a7b',
  transport: 'vxlan',
  mtu: 1400,
  listenPort: 51830,
  remote: '10.0.0.4',
  vni: 4242,
  pskEnabled: false,
  wireguard: null,
};
export const greLink: HostLinkState = {
  ...vxlanLink,
  linkId: 'l3',
  interfaceName: 'dic-99887766',
  transport: 'gre',
  mtu: 1476,
  local: '2001:db8:1::1',
  remote: '2001:db8:2::1',
  greKey: 42,
  vni: null,
};
export const state: Pick<HostDesiredState, 'links' | 'addresses' | 'routes' | 'policy' | 'peeringPolicy' | 'frr'> = {
  links: [wgLink, vxlanLink],
  addresses: [
    { interface: 'dic-0a1b2c3d', cidr: '10.200.3.1/32' },
    { interface: 'dic-4e5f6a7b', cidr: '10.200.3.1/32' },
    { interface: 'dic-ffffffff', cidr: '10.200.3.1/32' },
  ],
  routes: [
    { destination: '10.200.3.2/32', interface: 'dic-0a1b2c3d', metric: 10 },
    { destination: '10.30.0.0/24', interface: 'dic-0a1b2c3d', metric: 100 },
  ],
  policy: [
    {
      networkId: 'n1',
      interfaces: ['dic-0a1b2c3d', 'dic-4e5f6a7b'],
      defaultPolicy: 'deny',
      forwards: true,
      rules: [
        {
          action: 'accept',
          protocol: 'tcp',
          portFrom: 443,
          portTo: 443,
          sources: ['10.200.3.2/32', 'fd12::2/128'],
          destinations: null,
          comment: 'web',
        },
        {
          action: 'accept',
          protocol: 'icmp',
          portFrom: null,
          portTo: null,
          sources: null,
          destinations: null,
          comment: '',
        },
        {
          action: 'drop',
          protocol: 'udp',
          portFrom: 1000,
          portTo: 2000,
          sources: ['10.200.3.4/32'],
          destinations: ['fd12::1/128'],
          comment: '',
        },
      ],
    },
  ],
  peeringPolicy: [],
  frr: null,
};
export const frr: HostFrrState = {
  networkId: 'n1',
  routerId: '10.200.3.3',
  asn: 4200000000,
  ospfArea: '0.0.0.0',
  bfd: true,
  ospfInterfaces: [{ interface: 'dic-0a1b2c3d', cost: 10 }],
  announced: [{ cidr: '10.30.0.0/24', metric: 100 }],
  overlays: ['10.200.3.0/24'],
  bgpNeighbors: [
    { id: PEER_ID, address: '192.0.2.1', asn: 65001, bfd: true, passwordSet: true, description: 'office' },
  ],
  rejectPrefixes: ['0.0.0.0/0', '::/0', '10.0.0.0/16'],
};
