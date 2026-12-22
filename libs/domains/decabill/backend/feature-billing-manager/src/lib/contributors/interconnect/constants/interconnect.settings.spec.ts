import {
  INTERCONNECT_SETTINGS,
  interconnectAsnRange,
  interconnectChangeRetentionMs,
  interconnectCollectConcurrency,
  interconnectCollectIntervalMs,
  interconnectDynamicRoutingEnabled,
  interconnectHandshakeStaleSeconds,
  interconnectIpv6UlaEnabled,
  interconnectMaxExternalMembersPerNetwork,
  interconnectMaxLinksPerMember,
  interconnectMaxMembersPerNetwork,
  interconnectMaxNetworksPerCustomer,
  interconnectMaxPeeringsPerNetwork,
  interconnectMaxSubnetsPerMember,
  interconnectNetworkPrefixLength,
  interconnectOverlayPoolV4,
  interconnectPeeringEnabled,
  interconnectPeeringInvitationTtlMs,
  interconnectPortRange,
  interconnectReconcileIntervalMs,
} from './interconnect.settings';

describe('interconnect.settings', () => {
  it('declares every BILLING_INTERCONNECT_* setting once, with defaults', () => {
    const keys = INTERCONNECT_SETTINGS.map((setting) => setting.key);

    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toHaveLength(21);
    expect(keys.every((key) => key.startsWith('BILLING_INTERCONNECT_'))).toBe(true);
    expect(INTERCONNECT_SETTINGS.every((setting) => setting.defaultValue !== undefined && setting.title)).toBe(true);
    expect(INTERCONNECT_SETTINGS.find((s) => s.key === 'BILLING_INTERCONNECT_COLLECT_INTERVAL')?.restartRequired).toBe(
      true,
    );
  });

  it('defaults match the declared defaults', () => {
    const env = {};

    expect(interconnectMaxNetworksPerCustomer(env)).toBe(10);
    expect(interconnectMaxMembersPerNetwork(env)).toBe(50);
    expect(interconnectMaxExternalMembersPerNetwork(env)).toBe(20);
    expect(interconnectMaxLinksPerMember(env)).toBe(64);
    expect(interconnectMaxSubnetsPerMember(env)).toBe(16);
    expect(interconnectMaxPeeringsPerNetwork(env)).toBe(8);
    expect(interconnectOverlayPoolV4(env)).toBe('10.200.0.0/16');
    expect(interconnectNetworkPrefixLength(env)).toBe(24);
    expect(interconnectIpv6UlaEnabled(env)).toBe(true);
    expect(interconnectPortRange(env)).toEqual({ start: 51820, end: 52819 });
    expect(interconnectAsnRange(env)).toEqual({ start: 4200000000, end: 4200099999 });
    expect(interconnectDynamicRoutingEnabled(env)).toBe(true);
    expect(interconnectPeeringEnabled(env)).toBe(true);
    expect(interconnectPeeringInvitationTtlMs(env)).toBe(72 * 3_600_000);
    expect(interconnectCollectIntervalMs(env)).toBe(300_000);
    expect(interconnectCollectConcurrency(env)).toBe(3);
    expect(interconnectReconcileIntervalMs(env)).toBe(300_000);
    expect(interconnectHandshakeStaleSeconds(env)).toBe(180);
    expect(interconnectChangeRetentionMs(env)).toBe(90 * 86_400_000);

    for (const setting of INTERCONNECT_SETTINGS) {
      expect(setting.defaultValue).toBeDefined();
    }
  });

  it('clamps and falls back on invalid values', () => {
    expect(interconnectMaxMembersPerNetwork({ BILLING_INTERCONNECT_MAX_MEMBERS_PER_NETWORK: '1' })).toBe(2);
    expect(interconnectCollectConcurrency({ BILLING_INTERCONNECT_COLLECT_CONCURRENCY: '99' })).toBe(16);
    expect(interconnectCollectIntervalMs({ BILLING_INTERCONNECT_COLLECT_INTERVAL: 'abc' })).toBe(300_000);
    expect(interconnectCollectIntervalMs({ BILLING_INTERCONNECT_COLLECT_INTERVAL: '10' })).toBe(60_000);
    expect(interconnectMaxNetworksPerCustomer({ BILLING_INTERCONNECT_MAX_NETWORKS_PER_CUSTOMER: '12.5' })).toBe(10);
    expect(
      interconnectPortRange({
        BILLING_INTERCONNECT_PORT_RANGE_START: '60000',
        BILLING_INTERCONNECT_PORT_RANGE_END: '50000',
      }),
    ).toEqual({ start: 51820, end: 52819 });
    expect(interconnectAsnRange({ BILLING_INTERCONNECT_ASN_RANGE_START: '100' })).toEqual({
      start: 4200000000,
      end: 4200099999,
    });
    expect(interconnectIpv6UlaEnabled({ BILLING_INTERCONNECT_IPV6_ULA: 'off' })).toBe(false);
    expect(interconnectPeeringEnabled({ BILLING_INTERCONNECT_PEERING_ENABLED: 'maybe' })).toBe(true);
  });

  it('accepts only sane IPv4 pools and keeps the prefix inside the pool', () => {
    expect(interconnectOverlayPoolV4({ BILLING_INTERCONNECT_OVERLAY_POOL_V4: '100.64.0.0/12' })).toBe('100.64.0.0/12');
    expect(interconnectOverlayPoolV4({ BILLING_INTERCONNECT_OVERLAY_POOL_V4: '10.200.0.1/16' })).toBe('10.200.0.0/16');
    expect(interconnectOverlayPoolV4({ BILLING_INTERCONNECT_OVERLAY_POOL_V4: 'fd00::/48' })).toBe('10.200.0.0/16');
    expect(interconnectOverlayPoolV4({ BILLING_INTERCONNECT_OVERLAY_POOL_V4: '10.0.0.0/4' })).toBe('10.200.0.0/16');
    expect(
      interconnectNetworkPrefixLength({
        BILLING_INTERCONNECT_OVERLAY_POOL_V4: '10.200.0.0/20',
        BILLING_INTERCONNECT_NETWORK_PREFIX_LENGTH: '16',
      }),
    ).toBe(20);
  });
});
