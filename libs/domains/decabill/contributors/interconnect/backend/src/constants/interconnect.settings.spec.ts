import { INTERCONNECT_SETTINGS } from './interconnect.settings';

describe('settings of Interconnect', () => {
  const environment = { ...process.env };

  beforeEach(() => {
    for (const { key } of INTERCONNECT_SETTINGS.definitions) delete process.env[key];
  });

  afterEach(() => {
    process.env = { ...environment };
  });

  it('declares every BILLING_INTERCONNECT_* setting once, with defaults', () => {
    const { definitions } = INTERCONNECT_SETTINGS;
    const keys = definitions.map(({ key }) => key);

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(21);
    expect(keys.every((key) => key.startsWith('BILLING_INTERCONNECT_'))).toBe(true);
    expect(definitions.every((setting) => setting.defaultValue !== undefined && setting.title)).toBe(true);
    expect(definitions.filter(({ restartRequired }) => restartRequired).map(({ key }) => key)).toEqual([
      'BILLING_INTERCONNECT_COLLECT_INTERVAL',
      'BILLING_INTERCONNECT_RECONCILE_INTERVAL',
    ]);
  });

  it('has these defaults', () => {
    expect({ ...INTERCONNECT_SETTINGS.values }).toEqual({
      maxNetworksPerCustomer: 10,
      maxMembersPerNetwork: 50,
      maxExternalMembersPerNetwork: 20,
      maxLinksPerMember: 64,
      maxSubnetsPerMember: 16,
      maxPeeringsPerNetwork: 8,
      overlayPoolV4: '10.200.0.0/16',
      networkPrefixLength: 24,
      ipv6UlaEnabled: true,
      portRangeStart: 51_820,
      portRangeEnd: 52_819,
      asnRangeStart: 4_200_000_000,
      asnRangeEnd: 4_200_099_999,
      dynamicRoutingEnabled: true,
      peeringEnabled: true,
      peeringInvitationTtlHours: 72,
      collectIntervalMs: 300_000,
      collectConcurrency: 3,
      reconcileIntervalMs: 300_000,
      handshakeStaleSeconds: 180,
      changeRetentionDays: 90,
    });
  });

  it('clamps and falls back on invalid values', () => {
    Object.assign(process.env, {
      BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK: '1',
      BILLING_INTERCONNECT_COLLECT_CONCURRENCY: '99',
      BILLING_INTERCONNECT_COLLECT_INTERVAL: 'abc',
      BILLING_INTERCONNECT_RECONCILE_INTERVAL: '10',
      BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER: '12.5',
      BILLING_INTERCONNECT_IPV6_ULA: 'off',
      BILLING_INTERCONNECT_PEERING_ENABLED: 'maybe',
    });

    expect(INTERCONNECT_SETTINGS.values).toMatchObject({
      maxMembersPerNetwork: 2,
      collectConcurrency: 16,
      collectIntervalMs: 300_000,
      reconcileIntervalMs: 60_000,
      maxNetworksPerCustomer: 10,
      ipv6UlaEnabled: false,
      peeringEnabled: true,
    });
  });

  it.each([
    ['100.64.0.0/12', '100.64.0.0/12'],
    ['10.200.0.1/16', '10.200.0.0/16'],
    ['fd00::/48', '10.200.0.0/16'],
    ['10.0.0.0/4', '10.200.0.0/16'],
  ])('takes the pool %s as %s', (pool, used) => {
    process.env['BILLING_INTERCONNECT_OVERLAY_POOL_V4'] = pool;

    expect(INTERCONNECT_SETTINGS.values.overlayPoolV4).toBe(used);
  });
});
