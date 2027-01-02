import { type InterconnectSections } from '../types/interconnect-state.types';
import {
  type InterconnectExternalConfig,
  type InterconnectLink,
  type InterconnectMember,
  type InterconnectNetwork,
  type InterconnectNetworkDetail,
  type InterconnectNetworkList,
  type InterconnectServiceOverview,
} from '../types/interconnect.types';

export const NETWORK_ID = '11111111-1111-4111-8111-111111111111';
export const HUB_ID = '22222222-2222-4222-8222-222222222222';
export const SPOKE_ID = '33333333-3333-4333-8333-333333333333';
export const LAPTOP_ID = '44444444-4444-4444-8444-444444444444';
export const LINK_ID = '55555555-5555-4555-8555-555555555555';
export const EXTERNAL_LINK_ID = '66666666-6666-4666-8666-666666666666';
export const SUBNET_ID = '77777777-7777-4777-8777-777777777777';

/** Valid WireGuard keys (base64 of 32 bytes). */
export const PUBLIC_KEY_HUB = 'hXjPLmZCGwYaPO3VvBo5S3j4+SbP0xF5r6rV9ImWh2E=';
export const PUBLIC_KEY_LAPTOP = 'xTIBA5rboUvnH4htodjb6e697QjLERt1NAB4mZqp8Dg=';

export const NETWORK: InterconnectNetwork = {
  id: NETWORK_ID,
  userId: 'user-1',
  name: 'Office mesh',
  description: 'Servers and laptops',
  ipv4Cidr: '10.200.1.0/24',
  ipv6Cidr: 'fd12:3456:789a:1::/64',
  mode: 'static',
  defaultTransport: 'wireguard',
  mtu: null,
  defaultPolicy: 'allow',
  asn: null,
  ospfArea: '0.0.0.0',
  bfd: false,
  memberCount: 3,
  externalMemberCount: 1,
  linkCount: 2,
  linksUp: 1,
  peeringCount: 0,
  readOnly: false,
  createdAt: '2026-12-22T08:00:00.000Z',
  updatedAt: '2026-12-22T08:00:00.000Z',
};

function member(overrides: Partial<InterconnectMember>): InterconnectMember {
  return {
    id: HUB_ID,
    networkId: NETWORK_ID,
    kind: 'server',
    role: 'member',
    name: 'web-1',
    subscriptionId: 'sub-1',
    itemId: 'item-1',
    ipv4Address: '10.200.1.1',
    ipv6Address: null,
    publicKey: PUBLIC_KEY_HUB,
    endpointHost: null,
    listenPort: null,
    status: 'active',
    syncStatus: 'in_sync',
    error: null,
    lastSyncedAt: '2026-12-22T08:05:00.000Z',
    createdAt: '2026-12-22T08:00:00.000Z',
    ...overrides,
  };
}

export const HUB = member({ id: HUB_ID, role: 'gateway', name: 'gateway-1' });
export const SPOKE = member({
  id: SPOKE_ID,
  name: 'db-1',
  itemId: 'item-2',
  subscriptionId: 'sub-2',
  ipv4Address: '10.200.1.2',
  status: 'joining',
  syncStatus: 'pending',
});
export const LAPTOP = member({
  id: LAPTOP_ID,
  kind: 'external',
  name: 'laptop',
  subscriptionId: null,
  itemId: null,
  ipv4Address: '10.200.1.3',
  publicKey: PUBLIC_KEY_LAPTOP,
});

function link(overrides: Partial<InterconnectLink>): InterconnectLink {
  return {
    id: LINK_ID,
    networkId: NETWORK_ID,
    peeringId: null,
    memberAId: HUB_ID,
    memberBId: SPOKE_ID,
    transport: 'wireguard',
    transportPinned: false,
    underlay: 'private',
    underlayPinned: false,
    endpointA: '10.0.0.2',
    endpointB: '10.0.0.3',
    endpointPinA: null,
    endpointPinB: null,
    portA: 51820,
    portB: 51821,
    interfaceName: 'dic-55555555',
    vni: null,
    pskEnabled: false,
    unencrypted: false,
    status: 'up',
    lastHandshakeAt: '2026-12-22T08:06:00.000Z',
    rxBytes: 2048,
    txBytes: 1024,
    lastCollectedAt: '2026-12-22T08:06:00.000Z',
    readOnly: false,
    ...overrides,
  };
}

export const LINK = link({});
export const GRE_LINK = link({ id: 'gre-link', transport: 'gre', unencrypted: true, status: 'pending' });
export const EXTERNAL_LINK = link({
  id: EXTERNAL_LINK_ID,
  memberAId: HUB_ID,
  memberBId: LAPTOP_ID,
  underlay: 'public',
  interfaceName: 'dic-66666666',
  status: 'down',
});

export const DETAIL: InterconnectNetworkDetail = {
  ...NETWORK,
  members: [HUB, SPOKE, LAPTOP],
  links: [LINK, EXTERNAL_LINK],
  subnets: [
    {
      id: SUBNET_ID,
      networkId: NETWORK_ID,
      memberId: HUB_ID,
      cidr: '10.0.0.0/16',
      metric: 100,
      source: 'detected',
      createdAt: '2026-12-22T08:00:00.000Z',
    },
  ],
  warnings: [],
};

/** Settled network (nothing to poll). */
export const SETTLED_DETAIL: InterconnectNetworkDetail = {
  ...DETAIL,
  members: [HUB, { ...SPOKE, status: 'active', syncStatus: 'in_sync' }],
  links: [LINK],
};

export const LIST: InterconnectNetworkList = {
  items: [NETWORK],
  total: 1,
  readOnly: false,
  limits: {
    maxNetworks: 10,
    maxMembersPerNetwork: 50,
    maxExternalMembersPerNetwork: 20,
    maxLinksPerMember: 64,
    maxSubnetsPerMember: 16,
    maxPeeringsPerNetwork: 8,
    dynamicRoutingEnabled: true,
    peeringEnabled: true,
  },
};

export const SERVICE_OVERVIEW: InterconnectServiceOverview = {
  subscriptionId: 'sub-1',
  itemId: 'item-1',
  toolingInstalled: true,
  toolingBusy: false,
  networkManagerReadiness: 'ready',
  publicKey: PUBLIC_KEY_HUB,
  wireguardAvailable: true,
  frrInstalled: false,
  dockerDetected: false,
  readOnly: false,
  memberships: [
    {
      member: HUB,
      network: { id: NETWORK_ID, name: 'Office mesh', ipv4Cidr: '10.200.1.0/24', ipv6Cidr: null, mode: 'static' },
    },
  ],
  links: [LINK, GRE_LINK],
  lastCollectedAt: '2026-12-22T08:06:00.000Z',
  lastReconciledAt: '2026-12-22T08:05:00.000Z',
  error: null,
  warnings: [],
};

export const EXTERNAL_CONFIG: InterconnectExternalConfig = {
  memberId: LAPTOP_ID,
  networkId: NETWORK_ID,
  addresses: ['10.200.1.3/32', 'fd12:3456:789a:1::3/128'],
  mtu: 1420,
  peers: [
    {
      memberId: HUB_ID,
      linkId: EXTERNAL_LINK_ID,
      publicKey: PUBLIC_KEY_HUB,
      endpoint: '203.0.113.10:51822',
      allowedIps: ['10.200.1.0/24', '10.0.0.0/16'],
      pskEnabled: true,
      keepalive: 25,
    },
  ],
  warnings: [],
};

/** The tabs of the open network that load on their own. */
export const SECTIONS: InterconnectSections = {
  policy: {
    defaultPolicy: 'deny',
    rules: [
      {
        action: 'allow',
        protocol: 'tcp',
        port: '22',
        sourceKind: 'member',
        sourceRef: HUB_ID,
        destinationKind: 'subnet',
        destinationRef: SUBNET_ID,
        comment: 'ssh',
      },
    ],
  },
  routing: {
    mode: 'dynamic',
    asn: 4200000001,
    ospfArea: '0.0.0.0',
    bfd: true,
    dynamicRoutingEnabled: true,
    bgpPeers: [],
  },
  peerings: [
    {
      id: 'peering-1',
      status: 'active',
      side: 'a',
      networkId: NETWORK_ID,
      gatewayMemberId: HUB_ID,
      prefixes: ['10.200.1.0/24'],
      pendingPrefixes: null,
      remote: { networkName: 'Partner', prefixes: ['10.50.0.0/16'], pendingPrefixes: ['10.50.0.0/15'] },
      expiresAt: null,
      linkId: null,
      createdAt: '2026-12-22T08:00:00.000Z',
    },
  ],
  history: [
    {
      id: 'change-1',
      networkId: NETWORK_ID,
      memberId: HUB_ID,
      kind: 'member.add',
      status: 'applied',
      details: {},
      error: null,
      asAdmin: false,
      createdAt: '2026-12-22T08:00:00.000Z',
    },
  ],
};
