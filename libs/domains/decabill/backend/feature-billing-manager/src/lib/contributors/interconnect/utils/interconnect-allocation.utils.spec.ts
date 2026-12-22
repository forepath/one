import {
  allocateAsn,
  allocateGreKey,
  allocateInterfaceName,
  allocateMemberAddress,
  allocateNetworkCidr,
  allocatePort,
  allocateUlaNetwork,
  allocateVni,
  deriveMemberIpv6Address,
  generateUlaPrefix,
  hostOffset,
} from './interconnect-allocation.utils';

const LINK_ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('interconnect-allocation.utils', () => {
  describe('allocateNetworkCidr', () => {
    it('takes the first free network of the pool', () => {
      expect(allocateNetworkCidr('10.200.0.0/16', 24, [])).toBe('10.200.0.0/24');
      expect(allocateNetworkCidr('10.200.0.0/16', 24, ['10.200.0.0/24', '10.200.1.0/24'])).toBe('10.200.2.0/24');
    });

    it('skips larger and partial overlaps and ignores other families', () => {
      expect(allocateNetworkCidr('10.200.0.0/16', 24, ['10.200.0.0/20', 'fd00::/64'])).toBe('10.200.16.0/24');
      expect(allocateNetworkCidr('10.200.0.0/16', 24, ['10.200.0.5/32'])).toBe('10.200.1.0/24');
      expect(allocateNetworkCidr('10.200.0.0/16', 24, ['10.0.0.0/8'])).toBeNull();
    });

    it('stays fast on large pools and rejects impossible sizes', () => {
      const used = Array.from({ length: 2000 }, (_, i) => `10.${Math.floor(i / 256)}.${i % 256}.0/24`);

      expect(allocateNetworkCidr('10.0.0.0/8', 28, used)).toBe('10.7.208.0/28');
      expect(allocateNetworkCidr('10.200.0.0/16', 8, [])).toBeNull();
      expect(allocateNetworkCidr('bad', 24, [])).toBeNull();
      expect(allocateNetworkCidr('10.200.0.0/16', 33, [])).toBeNull();
    });
  });

  describe('member addresses', () => {
    it('allocates from .1 and never the broadcast address', () => {
      expect(allocateMemberAddress('10.200.3.0/24', [])).toBe('10.200.3.1');
      expect(allocateMemberAddress('10.200.3.0/24', ['10.200.3.1', '10.200.3.2/32'])).toBe('10.200.3.3');
      expect(allocateMemberAddress('10.200.3.0/30', ['10.200.3.1', '10.200.3.2'])).toBeNull();
      expect(allocateMemberAddress('fd00:1:2:3::/64', [])).toBe('fd00:1:2:3::1');
      expect(allocateMemberAddress('bad', [])).toBeNull();
    });

    it('mirrors the IPv4 host offset into the IPv6 network', () => {
      expect(hostOffset('10.200.3.0/24', '10.200.3.7')).toBe(BigInt(7));
      expect(hostOffset('10.200.3.0/24', '10.9.3.7')).toBeNull();
      expect(deriveMemberIpv6Address('fd12:3456:789a:1::/64', '10.200.3.0/24', '10.200.3.7')).toBe(
        'fd12:3456:789a:1::7',
      );
      expect(deriveMemberIpv6Address('10.0.0.0/24', '10.200.3.0/24', '10.200.3.7')).toBeNull();
    });
  });

  describe('ports, names, VNIs, keys, ASNs', () => {
    it('allocates per-host ports from the range', () => {
      expect(allocatePort({ start: 51820, end: 51822 }, [51820, null, undefined])).toBe(51821);
      expect(allocatePort({ start: 51820, end: 51822 }, [51820, 51821], [51822])).toBeNull();
    });

    it('derives interface names from the link id and avoids collisions', () => {
      expect(allocateInterfaceName(LINK_ID, new Set())).toBe('dic-0a1b2c3d');
      expect(allocateInterfaceName(LINK_ID, new Set(['dic-0a1b2c3d']))).toBe('dic-4e5f4a6b');
      const all = new Set(['dic-0a1b2c3d', 'dic-4e5f4a6b', 'dic-8c7d9e0f', 'dic-1a2b3c4d']);
      const fallback = allocateInterfaceName(LINK_ID, all);

      expect(fallback).toMatch(/^dic-[0-9a-f]{8}$/);
      expect(all.has(fallback as string)).toBe(false);
      expect(allocateInterfaceName(LINK_ID, new Set())!.length).toBeLessThanOrEqual(15);
    });

    it('allocates stable VNIs and GRE keys avoiding used values', () => {
      const vni = allocateVni(LINK_ID, new Set());

      expect(vni).toBeGreaterThanOrEqual(1);
      expect(vni).toBeLessThanOrEqual(16_777_215);
      expect(allocateVni(LINK_ID, new Set())).toBe(vni);
      expect(allocateVni(LINK_ID, new Set([vni as number]))).not.toBe(vni);
      const key = allocateGreKey(LINK_ID, new Set());

      expect(key).toBeGreaterThanOrEqual(1);
      expect(allocateGreKey(LINK_ID, new Set([key as number]))).not.toBe(key);
    });

    it('allocates ASNs', () => {
      expect(allocateAsn({ start: 4200000000, end: 4200000002 }, [4200000000])).toBe(4200000001);
      expect(allocateAsn({ start: 4200000000, end: 4200000000 }, [4200000000])).toBeNull();
    });
  });

  describe('ULA', () => {
    it('generates an RFC 4193 /48', () => {
      expect(generateUlaPrefix(() => Buffer.from([0x12, 0x34, 0x56, 0x78, 0x9a]))).toBe('fd12:3456:789a::/48');
      expect(generateUlaPrefix()).toMatch(/^fd[0-9a-f]{2}:[0-9a-f]{1,4}:[0-9a-f]{1,4}::\/48$/);
    });

    it('allocates /64 networks from subnet id 1', () => {
      expect(allocateUlaNetwork('fd12:3456:789a::/48', [])).toBe('fd12:3456:789a:1::/64');
      expect(allocateUlaNetwork('fd12:3456:789a::/48', ['fd12:3456:789a:1::/64', null, 'fd99::/64'])).toBe(
        'fd12:3456:789a:2::/64',
      );
      expect(allocateUlaNetwork('fd12:3456:789a::/64', [])).toBeNull();
    });
  });
});
