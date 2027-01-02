/// <reference types="jest" />
import type { InterconnectLinkEntity } from '../entities/interconnect-link.entity';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import type { InterconnectSummaryEntity } from '../entities/interconnect-summary.entity';

export const USER_ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
export const NETWORK_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
export const SUB_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
export const ITEM_ID = 'cccccccc-0000-4000-8000-000000000001';
export const SUB_2 = 'bbbbbbbb-0000-4000-8000-000000000002';
export const ITEM_2 = 'cccccccc-0000-4000-8000-000000000002';
export const KEY_A = 'q1yG4k3C3Y0r3gUzJXDGfXzq5O1l8nQn5p0JmJfQe1Y=';
export const KEY_B = 'mF2s1F3b3m0yK7zq2xY6m3qP8dVq6nXx8wq1r9t5a2E=';
export const KEY_X = 'HIgo9xNzJMWLKASShiTqIybxZ0U3wGLiUeJ1PKf8ykw=';

/** Mocked methods by their name. */
export type SpecMocks = Record<string, jest.Mock>;

/** Methods that resolve to their default, or to nothing. */
export function mockOf<T extends string>(
  names: readonly T[],
  defaults: Partial<Record<T, unknown>> = {},
): Record<T, jest.Mock> {
  return Object.fromEntries(
    names.map((name) => [name, jest.fn().mockResolvedValue(defaults[name] as never)]),
  ) as Record<T, jest.Mock>;
}

export function network(overrides: Partial<InterconnectNetworkEntity> = {}): InterconnectNetworkEntity {
  return {
    id: NETWORK_ID,
    tenantId: 'default',
    userId: USER_ID,
    name: 'office',
    description: '',
    ipv4Cidr: '10.200.0.0/24',
    ipv6Cidr: null,
    mode: 'static',
    defaultTransport: 'wireguard',
    mtu: null,
    defaultPolicy: 'allow',
    asn: null,
    ospfArea: '0.0.0.0',
    bfd: false,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

export function member(id: string, overrides: Partial<InterconnectMemberEntity> = {}): InterconnectMemberEntity {
  return {
    id,
    tenantId: 'default',
    networkId: NETWORK_ID,
    kind: 'server',
    subscriptionId: SUB_ID,
    itemId: ITEM_ID,
    name: id,
    role: 'member',
    ipv4Address: '10.200.0.1',
    ipv6Address: null,
    publicKey: KEY_A,
    endpointHost: null,
    listenPort: null,
    status: 'active',
    syncStatus: 'in_sync',
    error: null,
    lastSyncedAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

export function link(
  id: string,
  a: string,
  b: string,
  overrides: Partial<InterconnectLinkEntity> = {},
): InterconnectLinkEntity {
  return {
    id,
    tenantId: 'default',
    networkId: NETWORK_ID,
    peeringId: null,
    memberAId: a,
    memberBId: b,
    transport: 'wireguard',
    underlay: 'public',
    endpointA: '203.0.113.10',
    endpointB: '203.0.113.20',
    endpointPinA: null,
    endpointPinB: null,
    portA: 51820,
    portB: 51820,
    interfaceName: 'dic-0a1b2c3d',
    vni: null,
    greKey: null,
    pskEnabled: false,
    transportPinned: false,
    underlayPinned: false,
    pskGeneration: 0,
    pskAppliedA: 0,
    pskAppliedB: 0,
    status: 'pending',
    lastHandshakeAt: null,
    rxBytes: 0,
    txBytes: 0,
    lastCollectedAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

export function summary(overrides: Partial<InterconnectSummaryEntity> = {}): InterconnectSummaryEntity {
  return {
    itemId: ITEM_ID,
    tenantId: 'default',
    subscriptionId: SUB_ID,
    toolingInstalled: true,
    publicKey: KEY_A,
    wireguardAvailable: true,
    frrInstalled: false,
    frrForeign: false,
    dockerDetected: false,
    firewallBackend: 'ufw',
    publicIpv4: '203.0.113.10',
    publicIpv6: null,
    privateNetworks: [],
    primaryNetworks: [],
    hostWarnings: [],
    appliedHash: null,
    lastCollectedAt: null,
    lastReconciledAt: null,
    error: null,
    updatedAt: new Date('2026-12-01T00:00:00Z'),
    ...overrides,
  };
}

export function item(overrides: Record<string, unknown> = {}): Record<string, unknown> & { id: string } {
  return {
    id: ITEM_ID,
    subscriptionId: SUB_ID,
    provisioningStatus: 'active',
    providerReference: 'srv-1',
    sshPrivateKey: 'KEY',
    suspendedAt: null,
    hostname: 'web-1',
    displayName: null,
    serverInfoSnapshot: { publicIp: '203.0.113.10' },
    ...overrides,
  };
}

export function interconnectRow(defaults: Record<string, string> = {}): Record<string, unknown> {
  return {
    id: 'sa-1',
    status: 'active',
    addon: {
      id: 'addon-ic',
      key: 'interconnect',
      implementationType: 'module',
      moduleKey: 'interconnect',
      configDefaultValues: defaults,
    },
  };
}
