import { HOST_PUBLIC_KEY } from './__fixtures__/interconnect-detect.fixtures';
import {
  addressToBigInt,
  bigIntToAddress,
  cidrContains,
  cidrRange,
  cidrsOverlap,
  findOverlayConflicts,
  isUnencryptedTransport,
  isPrivatePeeringPrefix,
  isUuid,
  isValidationError,
  normalizePeeringPrefixes,
  overlappingPrefix,
  normalizePolicyRule,
  normalizePolicyRules,
  reservedRangeOf,
  validateAnnouncedPrefix,
  validateAsn,
  validateBgpPassword,
  validateBgpPeerAddress,
  validateComment,
  validateDescription,
  validateEndpointHost,
  validateGreKey,
  validateInterconnectInterfaceName,
  validateListenPort,
  validateMemberName,
  validateMetric,
  validateMtu,
  validateNetworkName,
  validateOspfArea,
  validateOverlayCidr,
  validatePortInRange,
  validateVni,
  validateWireguardKey,
  type ValidationResult,
} from './interconnect-validation.utils';

function value<T>(result: ValidationResult<T>): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

function fails(result: ValidationResult<unknown>): boolean {
  return isValidationError(result);
}

const MEMBER = '11111111-1111-4111-8111-111111111111';
const SUBNET = '22222222-2222-4222-8222-222222222222';
const context = { memberIds: new Set([MEMBER]), subnetIds: new Set([SUBNET]) };

describe('interconnect-validation.utils', () => {
  describe('address arithmetic', () => {
    it('converts addresses both ways (RFC 5952 for IPv6)', () => {
      expect(bigIntToAddress(addressToBigInt('10.200.0.1')!.value, 'ipv4')).toBe('10.200.0.1');
      expect(bigIntToAddress(addressToBigInt('2001:DB8:0:0:0:0:0:1')!.value, 'ipv6')).toBe('2001:db8::1');
      expect(bigIntToAddress(addressToBigInt('fd00:0:0:1::')!.value, 'ipv6')).toBe('fd00:0:0:1::');
      expect(bigIntToAddress(addressToBigInt('1:0:1:0:1:0:1:0')!.value, 'ipv6')).toBe('1:0:1:0:1:0:1:0');
      expect(bigIntToAddress(BigInt(0), 'ipv6')).toBe('::');
      expect(addressToBigInt('nope')).toBeNull();
    });

    it('computes ranges, overlap and containment', () => {
      expect(cidrRange('10.200.3.7/24')?.cidr).toBe('10.200.3.0/24');
      expect(cidrRange('10.0.0.1')?.prefixLength).toBe(32);
      expect(cidrRange('bad')).toBeNull();
      expect(cidrsOverlap('10.0.0.0/8', '10.200.0.0/16')).toBe(true);
      expect(cidrsOverlap('10.0.0.0/16', '10.1.0.0/16')).toBe(false);
      expect(cidrsOverlap('10.0.0.0/8', 'fd00::/8')).toBe(false);
      expect(cidrContains('10.0.0.0/16', '10.0.0.3')).toBe(true);
      expect(cidrContains('10.0.0.0/24', '10.0.0.0/16')).toBe(false);
      expect(cidrContains('fd12:3456:789a::/48', 'fd12:3456:789a:1::/64')).toBe(true);
    });
  });

  describe('reserved ranges and overlays', () => {
    it('flags loopback, link-local, multicast and the default route', () => {
      expect(reservedRangeOf('127.0.0.0/8')).toBe('loopback');
      expect(reservedRangeOf('169.254.1.0/24')).toBe('link-local');
      expect(reservedRangeOf('224.0.0.0/24')).toBe('multicast');
      expect(reservedRangeOf('fe80::/64')).toBe('link-local');
      expect(reservedRangeOf('10.0.0.0/8')).toBeNull();
      expect(reservedRangeOf('100.64.0.0/10')).toBeNull();
    });

    it('validates overlay networks', () => {
      expect(value(validateOverlayCidr('10.200.3.0/24')).cidr).toBe('10.200.3.0/24');
      expect(value(validateOverlayCidr('100.64.10.0/24')).cidr).toBe('100.64.10.0/24');
      expect(value(validateOverlayCidr('fd12:3456:789a:1::/64', 'ipv6')).cidr).toBe('fd12:3456:789a:1::/64');
      expect(fails(validateOverlayCidr('10.200.3.1/24'))).toBe(true);
      expect(fails(validateOverlayCidr('10.0.0.0/8'))).toBe(true);
      expect(fails(validateOverlayCidr('10.0.0.0/30'))).toBe(true);
      expect(fails(validateOverlayCidr('0.0.0.0/0'))).toBe(true);
      expect(fails(validateOverlayCidr('127.1.0.0/16'))).toBe(true);
      expect(fails(validateOverlayCidr('fd00::/64'))).toBe(true);
      expect(fails(validateOverlayCidr('10.0.0.0/24; rm -rf /'))).toBe(true);
    });

    it('finds conflicts with host addresses, routes, underlay and other networks', () => {
      const conflicts = findOverlayConflicts('10.0.0.0/24', {
        hostAddresses: [{ cidr: '10.0.0.2/32', ref: 'enp7s0' }],
        hostRoutes: [{ cidr: 'default' }, { cidr: '0.0.0.0/0' }, { cidr: '10.0.0.0/16', ref: 'enp7s0' }],
        underlayAddresses: ['10.0.0.3'],
        networks: [
          { id: 'n1', cidr: '10.0.0.128/25' },
          { id: 'self', cidr: '10.0.0.0/24' },
          { id: 'v6', cidr: null },
        ],
        excludeNetworkId: 'self',
      });

      expect(conflicts.map((conflict) => conflict.kind)).toEqual(['host_address', 'host_route', 'underlay', 'network']);
      expect(findOverlayConflicts('100.64.0.0/24', { underlayAddresses: ['100.64.0.5'] })).toHaveLength(1);
      expect(findOverlayConflicts('100.64.0.0/24', { underlayAddresses: ['203.0.113.10'] })).toHaveLength(0);
    });
  });

  describe('announced prefixes and peering prefixes', () => {
    it('rejects default routes, reserved ranges and overlay overlaps', () => {
      expect(value(validateAnnouncedPrefix('10.30.0.0/24')).cidr).toBe('10.30.0.0/24');
      expect(fails(validateAnnouncedPrefix('0.0.0.0/0'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('::/0'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('224.1.0.0/16'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('10.30.0.1/24'))).toBe(true);
      expect(fails(validateAnnouncedPrefix('10.200.0.0/16', { overlayCidrs: ['10.200.3.0/24'] }))).toBe(true);
    });

    it('normalizes peering prefixes inside the network', () => {
      expect(
        value(
          normalizePeeringPrefixes(['10.200.3.0/24', '10.200.3.0/24', '10.30.0.0/25'], {
            within: ['10.200.3.0/24', '10.30.0.0/24'],
          }),
        ),
      ).toEqual(['10.200.3.0/24', '10.30.0.0/25']);
      expect(fails(normalizePeeringPrefixes(['10.99.0.0/24'], { within: ['10.200.3.0/24'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes('10.0.0.0/8', { within: [] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['0.0.0.0/0'], { within: ['0.0.0.0/0'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(new Array(33).fill('10.0.0.0/24'), { within: ['10.0.0.0/8'] }))).toBe(true);
      // Private address space only (RFC 1918, RFC 6598, ULA), at least /8 (IPv4) and /32 (IPv6).
      expect(fails(normalizePeeringPrefixes(['8.8.8.0/24'], { within: ['8.8.8.0/24'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['0.0.0.0/1'], { within: ['0.0.0.0/1'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['2001:db8::/48'], { within: ['2001:db8::/32'] }))).toBe(true);
      expect(fails(normalizePeeringPrefixes(['fc00::/7'], { within: ['fc00::/7'] }))).toBe(true);
      expect(
        value(
          normalizePeeringPrefixes(['172.16.4.0/24', '100.64.1.0/24', '192.168.0.0/16', 'fd12:3456::/32'], {
            within: ['172.16.0.0/12', '100.64.0.0/10', '192.168.0.0/16', 'fd00::/8'],
          }),
        ),
      ).toEqual(['172.16.4.0/24', '100.64.1.0/24', '192.168.0.0/16', 'fd12:3456::/32']);
      expect(isPrivatePeeringPrefix('172.32.0.0/24')).toBe(false);
      expect(overlappingPrefix('10.0.0.0/24', ['192.168.0.0/16', '10.0.0.5/32'])).toBe('10.0.0.5/32');
      expect(overlappingPrefix('10.1.0.0/24', ['10.0.0.5/32'])).toBeNull();
    });
  });

  describe('names and texts', () => {
    it('validates names, descriptions and comments', () => {
      expect(value(validateNetworkName('  Office   mesh '))).toBe('Office mesh');
      expect(value(validateMemberName('Laptop (Anna)'))).toBe('Laptop (Anna)');
      expect(fails(validateNetworkName(''))).toBe(true);
      expect(fails(validateNetworkName('a'.repeat(65)))).toBe(true);
      expect(fails(validateNetworkName('x"; drop'))).toBe(true);
      expect(fails(validateNetworkName('$(id)'))).toBe(true);
      expect(value(validateDescription(undefined))).toBe('');
      expect(value(validateDescription("Ann's servers!"))).toBe("Ann's servers!");
      expect(fails(validateDescription('<script>'))).toBe(true);
      expect(value(validateComment('allow web'))).toBe('allow web');
      expect(fails(validateComment('a`b'))).toBe(true);
    });
  });

  describe('keys and numbers', () => {
    it('validates WireGuard keys', () => {
      expect(value(validateWireguardKey(` ${HOST_PUBLIC_KEY} `))).toBe(HOST_PUBLIC_KEY);
      expect(fails(validateWireguardKey('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='))).toBe(true);
      expect(fails(validateWireguardKey(HOST_PUBLIC_KEY.slice(1)))).toBe(true);
      expect(fails(validateWireguardKey(`${HOST_PUBLIC_KEY.slice(0, 42)}B=`))).toBe(true);
      expect(fails(validateWireguardKey(`${HOST_PUBLIC_KEY}\nx`))).toBe(true);
      expect(fails(validateWireguardKey(42))).toBe(true);
    });

    it('validates ASNs, ports, MTU, VNI, GRE keys and OSPF areas', () => {
      expect(value(validateAsn('4200000001'))).toBe(4200000001);
      expect(fails(validateAsn(65000))).toBe(true);
      expect(value(validateAsn(65000, { min: 1, max: 4294967294 }))).toBe(65000);
      expect(value(validatePortInRange('51830', { start: 51820, end: 52819 }))).toBe(51830);
      expect(fails(validatePortInRange(22, { start: 51820, end: 52819 }))).toBe(true);
      expect(value(validateListenPort(''))).toBeNull();
      expect(value(validateListenPort(51820))).toBe(51820);
      expect(fails(validateListenPort(70000))).toBe(true);
      expect(value(validateMtu(null))).toBeNull();
      expect(value(validateMtu('1400'))).toBe(1400);
      expect(fails(validateMtu(1000))).toBe(true);
      expect(value(validateVni(4242))).toBe(4242);
      expect(fails(validateVni(0))).toBe(true);
      expect(fails(validateVni(16_777_216))).toBe(true);
      expect(value(validateGreKey(42))).toBe(42);
      expect(fails(validateGreKey(-1))).toBe(true);
      expect(value(validateOspfArea(undefined))).toBe('0.0.0.0');
      expect(value(validateOspfArea(1))).toBe('0.0.0.1');
      expect(value(validateOspfArea('0.0.0.5'))).toBe('0.0.0.5');
      expect(fails(validateOspfArea('backbone'))).toBe(true);
      expect(value(validateMetric(undefined, 100))).toBe(100);
      expect(fails(validateMetric(70000, 100))).toBe(true);
    });

    it('validates interface names, endpoints, BGP neighbors and passwords', () => {
      expect(value(validateInterconnectInterfaceName('dic-0a1b2c3d'))).toBe('dic-0a1b2c3d');
      expect(fails(validateInterconnectInterfaceName('eth0'))).toBe(true);
      expect(fails(validateInterconnectInterfaceName('dic-0A1B2C3D'))).toBe(true);
      expect(value(validateEndpointHost('VPN.Example.com'))).toBe('vpn.example.com');
      expect(value(validateEndpointHost('203.0.113.7'))).toBe('203.0.113.7');
      expect(value(validateEndpointHost(''))).toBeNull();
      expect(fails(validateEndpointHost('localhost'))).toBe(true);
      expect(fails(validateEndpointHost('127.0.0.1'))).toBe(true);
      expect(fails(validateEndpointHost('a.b;id'))).toBe(true);
      expect(fails(validateEndpointHost('1.2.3.999'))).toBe(true);
      expect(value(validateBgpPeerAddress('192.0.2.1')).family).toBe('ipv4');
      expect(fails(validateBgpPeerAddress('224.0.0.5'))).toBe(true);
      expect(value(validateBgpPassword('s3cret-pw'))).toBe('s3cret-pw');
      expect(value(validateBgpPassword(undefined))).toBeNull();
      expect(fails(validateBgpPassword('with space'))).toBe(true);
      expect(fails(validateBgpPassword("quo'te"))).toBe(true);
      expect(fails(validateBgpPassword('a'.repeat(81)))).toBe(true);
      expect(isUuid(MEMBER)).toBe(true);
      expect(isUuid('x')).toBe(false);
      expect(isUnencryptedTransport('vxlan')).toBe(true);
      expect(isUnencryptedTransport('wireguard')).toBe(false);
    });
  });

  describe('policy rules', () => {
    it('normalizes rules with member, subnet and CIDR endpoints', () => {
      expect(
        value(
          normalizePolicyRule(
            {
              action: 'allow',
              protocol: 'tcp',
              port: '80-90',
              sourceKind: 'member',
              sourceRef: MEMBER,
              destinationKind: 'cidr',
              destinationRef: '10.30.0.0/24',
              comment: 'web',
            },
            context,
          ),
        ),
      ).toEqual({
        action: 'allow',
        protocol: 'tcp',
        portFrom: 80,
        portTo: 90,
        sourceKind: 'member',
        sourceRef: MEMBER,
        destinationKind: 'cidr',
        destinationRef: '10.30.0.0/24',
        comment: 'web',
      });
      expect(
        value(normalizePolicyRule({ action: 'deny', destinationKind: 'subnet', destinationRef: SUBNET }, context)),
      ).toMatchObject({ protocol: 'any', sourceKind: 'any', sourceRef: null, destinationRef: SUBNET });
      expect(
        value(normalizePolicyRule({ action: 'deny', sourceKind: 'cidr', sourceRef: '0.0.0.0/0' }, context)),
      ).toMatchObject({ sourceKind: 'any', sourceRef: null });
    });

    it('rejects foreign refs, bad actions and ports without tcp/udp', () => {
      expect(fails(normalizePolicyRule({ action: 'reject' }, context))).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', protocol: 'gre' }, context))).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', protocol: 'icmp', port: 80 }, context))).toBe(true);
      expect(
        fails(
          normalizePolicyRule(
            { action: 'allow', sourceKind: 'member', sourceRef: '33333333-3333-4333-8333-333333333333' },
            context,
          ),
        ),
      ).toBe(true);
      expect(fails(normalizePolicyRule({ action: 'allow', sourceKind: 'host', sourceRef: 'x' }, context))).toBe(true);
      expect(
        fails(normalizePolicyRule({ action: 'allow', destinationKind: 'cidr', destinationRef: 'nope' }, context)),
      ).toBe(true);
    });

    it('normalizes a whole ordered list', () => {
      expect(value(normalizePolicyRules([{ action: 'allow' }, { action: 'deny' }], context))).toHaveLength(2);
      expect(normalizePolicyRules([{ action: 'allow' }, { action: 'x' }], context)).toEqual({
        error: 'Rule 2: action must be one of allow, deny',
      });
      expect(fails(normalizePolicyRules('nope', context))).toBe(true);
      expect(fails(normalizePolicyRules([null], context))).toBe(true);
      expect(fails(normalizePolicyRules(new Array(201).fill({ action: 'allow' }), context))).toBe(true);
    });
  });
});
