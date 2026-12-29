import { normalizeInterconnectError } from './interconnect.errors';
import {
  buildLinkRows,
  buildSubnetRows,
  endpointCandidateLabel,
  formatBytes,
  gatewayMembers,
  subnetMembers,
  hasTransitMember,
  isPrivatePeeringPrefix,
  linkEndPinnable,
  linkHasEndpointPin,
  looksLikeAddress,
  looksLikeCidr,
  looksLikePortRange,
  newPolicyRow,
  parsePrefixes,
  policyEndpointLabel,
  policyRowValid,
  toPolicyInput,
  toPolicyRows,
} from './interconnect.utils';
import { HUB, HUB_ID, DETAIL, LAPTOP, LINK, SPOKE, SUBNET_ID } from './state/interconnect.test-fixtures';

describe('interconnect utils', () => {
  it('labels endpoint candidates and knows which link ends can be pinned', () => {
    const words = { private: 'private', public: 'public' };

    expect(
      endpointCandidateLabel(
        { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
        words,
      ),
    ).toBe('10.0.0.2 (enp7s0, private 10.0.0.0/16)');
    expect(
      endpointCandidateLabel(
        { address: '188.245.50.150', family: 'ipv4', kind: 'public', interface: null, cidr: null },
        words,
      ),
    ).toBe('188.245.50.150 (public)');
    expect(linkEndPinnable(LINK, [HUB, SPOKE], 'a')).toBe(true);
    expect(linkEndPinnable({ memberAId: HUB_ID, memberBId: LAPTOP.id }, [HUB, LAPTOP], 'b')).toBe(false);
    expect(linkEndPinnable({ memberAId: null, memberBId: HUB_ID }, [HUB], 'a')).toBe(false);
    expect(linkHasEndpointPin(LINK)).toBe(false);
    expect(linkHasEndpointPin({ endpointPinA: null, endpointPinB: '10.0.0.3' })).toBe(true);
  });

  it('formats byte counters', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2.0 KiB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MiB');
    expect(formatBytes(null)).toBe('-');
    expect(formatBytes(-1)).toBe('-');
  });

  it('checks the shape of networks, addresses and port ranges', () => {
    expect(looksLikeCidr('10.200.0.0/16')).toBe(true);
    expect(looksLikeCidr('fd00::/48')).toBe(true);
    expect(looksLikeCidr('10.200.0.0')).toBe(false);
    expect(looksLikeCidr('300.1.1.1/24')).toBe(false);
    expect(looksLikeCidr('10.0.0.0/33')).toBe(false);
    expect(looksLikeCidr('10.0.0.0/8; rm -rf /')).toBe(false);
    expect(looksLikeAddress('192.0.2.1')).toBe(true);
    expect(looksLikeAddress('2001:db8::1')).toBe(true);
    expect(looksLikeAddress('example.com')).toBe(false);
    expect(looksLikePortRange('')).toBe(true);
    expect(looksLikePortRange('443')).toBe(true);
    expect(looksLikePortRange('8000-8100')).toBe(true);
    expect(looksLikePortRange('8100-8000')).toBe(false);
    expect(looksLikePortRange('0')).toBe(false);
    expect(looksLikePortRange('70000')).toBe(false);
  });

  it('parses prefix lists', () => {
    expect(parsePrefixes(' 10.0.0.0/16,10.1.0.0/16\n10.0.0.0/16 ;fd00::/48 ')).toEqual([
      '10.0.0.0/16',
      '10.1.0.0/16',
      'fd00::/48',
    ]);
    expect(parsePrefixes('')).toEqual([]);
  });

  it('accepts only private peering prefixes of at least /8 (IPv4) or /32 (IPv6)', () => {
    for (const ok of [
      '10.0.0.0/8',
      '10.200.1.0/24',
      '172.31.0.0/16',
      '192.168.10.0/24',
      '100.64.0.0/10',
      'fd12::/48',
    ]) {
      expect(isPrivatePeeringPrefix(ok)).toBe(true);
    }

    for (const bad of [
      '8.8.8.0/24',
      '0.0.0.0/1',
      '172.32.0.0/16',
      '100.128.0.0/16',
      '10.0.0.0/7',
      '192.168.0.0/15',
      '2001:db8::/48',
      'fc00::/7',
      '::/0',
      'not a prefix',
    ]) {
      expect(isPrivatePeeringPrefix(bad)).toBe(false);
    }
  });

  it('builds link and subnet rows with member names', () => {
    const [row] = buildLinkRows([LINK], DETAIL.members);

    expect(row.endA).toBe('gateway-1');
    expect(row.endB).toBe('db-1');
    expect(buildLinkRows([{ ...LINK, memberBId: 'abcdef12-0000' }], DETAIL.members)[0].endB).toBe('abcdef12');
    // The other customer's end of a peering link is hidden.
    expect(buildLinkRows([{ ...LINK, memberBId: null, readOnly: true }], DETAIL.members)[0].endB).toBe('Other network');
    expect(buildSubnetRows(DETAIL.subnets, DETAIL.members)[0].memberName).toBe('gateway-1');
  });

  it('finds gateways and transit members', () => {
    expect(subnetMembers(DETAIL.members)).toEqual([HUB, LAPTOP]);
    expect(gatewayMembers(DETAIL.members).map((member) => member.id)).toEqual([HUB_ID]);
    expect(hasTransitMember(DETAIL.members)).toBe(true);
    expect(hasTransitMember([SPOKE, LAPTOP])).toBe(false);
    // An external device is never a transit member.
    expect(hasTransitMember([{ ...LAPTOP, role: 'hub' }])).toBe(false);
  });

  describe('policy rows', () => {
    const context = { memberIds: new Set([HUB_ID]), subnetIds: new Set([SUBNET_ID]) };

    it('round-trips rules and drops refs / ports that do not apply', () => {
      const rows = toPolicyRows({
        defaultPolicy: 'deny',
        rules: [
          {
            action: 'allow',
            protocol: 'tcp',
            port: '443',
            sourceKind: 'member',
            sourceRef: HUB_ID,
            destinationKind: 'cidr',
            destinationRef: '10.0.0.0/16',
            comment: 'web',
          },
        ],
      });

      expect(toPolicyInput(rows)).toEqual([
        {
          action: 'allow',
          protocol: 'tcp',
          port: '443',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'cidr',
          destinationRef: '10.0.0.0/16',
          comment: 'web',
        },
      ]);
      expect(
        toPolicyInput([{ ...newPolicyRow(), protocol: 'icmp', port: '22', sourceRef: 'stale', comment: ' ' }]),
      ).toEqual([{ action: 'allow', protocol: 'icmp', sourceKind: 'any', destinationKind: 'any' }]);
      expect(toPolicyRows(null)).toEqual([]);
    });

    it('validates rows against the network', () => {
      expect(policyRowValid(newPolicyRow(), context)).toBe(true);
      expect(policyRowValid({ ...newPolicyRow(), port: '22' }, context)).toBe(false);
      expect(policyRowValid({ ...newPolicyRow(), protocol: 'tcp', port: '22' }, context)).toBe(true);
      expect(policyRowValid({ ...newPolicyRow(), sourceKind: 'member', sourceRef: 'other' }, context)).toBe(false);
      expect(policyRowValid({ ...newPolicyRow(), destinationKind: 'subnet', destinationRef: SUBNET_ID }, context)).toBe(
        true,
      );
      expect(policyRowValid({ ...newPolicyRow(), sourceKind: 'cidr', sourceRef: 'nope' }, context)).toBe(false);
      expect(policyRowValid({ ...newPolicyRow(), comment: 'x'.repeat(65) }, context)).toBe(false);
    });

    it('labels rule sides', () => {
      expect(policyEndpointLabel('any', null, DETAIL.members, DETAIL.subnets, 'Any')).toBe('Any');
      expect(policyEndpointLabel('member', HUB_ID, DETAIL.members, DETAIL.subnets, 'Any')).toBe('gateway-1');
      expect(policyEndpointLabel('subnet', SUBNET_ID, DETAIL.members, DETAIL.subnets, 'Any')).toBe('10.0.0.0/16');
      expect(policyEndpointLabel('cidr', '10.9.0.0/16', DETAIL.members, DETAIL.subnets, 'Any')).toBe('10.9.0.0/16');
    });
  });

  it('localizes known error codes and falls back to the API message', () => {
    expect(normalizeInterconnectError({ error: { code: 'INTERCONNECT_READ_ONLY', message: 'x' } })).toBe(
      'Private networks are read-only for your account.',
    );
    expect(
      normalizeInterconnectError({ error: { code: 'INTERCONNECT_LIMIT_REACHED', message: 'At most 10 networks' } }),
    ).toBe('The limit for this has been reached. (At most 10 networks)');
    expect(
      normalizeInterconnectError({ error: { code: 'INTERCONNECT_DYNAMIC_NETWORK_CONFLICT', message: 'raw' } }),
    ).toContain('only one network with dynamic routing');
    expect(normalizeInterconnectError({ error: { message: ['name must be shorter'] } })).toBe('name must be shorter');
    expect(normalizeInterconnectError({ error: { code: 'OTHER', message: 'Plain' } })).toBe('Plain');
    expect(normalizeInterconnectError(new Error('boom'))).toBe('boom');
    expect(normalizeInterconnectError(undefined)).toBe('An unexpected error occurred.');
  });
});
