import { ipv6ToBytes, isValidationError, parseCidr } from './network-addresses.utils';

function value<T>(result: { value: T } | { error: string }): T {
  if (isValidationError(result)) throw new Error(result.error);

  return result.value;
}

describe('addresses', () => {
  describe('parseCidr', () => {
    it('normalizes networks and bare addresses', () => {
      expect(value(parseCidr('10.0.0.0/8')).cidr).toBe('10.0.0.0/8');
      expect(value(parseCidr('203.0.113.7')).cidr).toBe('203.0.113.7/32');
      expect(value(parseCidr('2001:DB8::/32'))).toEqual({
        address: '2001:db8::',
        prefixLength: 32,
        family: 'ipv6',
        cidr: '2001:db8::/32',
      });
    });

    it('rejects host bits unless allowed', () => {
      expect(isValidationError(parseCidr('10.0.0.1/8'))).toBe(true);
      expect(isValidationError(parseCidr('2001:db8::1/32'))).toBe(true);
      expect(value(parseCidr('10.0.0.1/8', { allowHostBits: true })).cidr).toBe('10.0.0.1/8');
    });

    it.each(['10.0.0.0/33', '10.0.0.0/-1', 'example.com', '10.0.0.0/8/1', '10.0.0.0/8;id', '$(id)', '', ' ', '::/129'])(
      'rejects %p',
      (input) => {
        expect(isValidationError(parseCidr(input))).toBe(true);
      },
    );
  });

  it('expands IPv6 addresses', () => {
    expect(ipv6ToBytes('::1')).toEqual([...Array(15).fill(0), 1]);
    expect(ipv6ToBytes('::ffff:10.0.0.1')).toEqual([...Array(10).fill(0), 0xff, 0xff, 10, 0, 0, 1]);
    expect(ipv6ToBytes('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(ipv6ToBytes('1::2::3')).toBeNull();
    expect(ipv6ToBytes('64:ff9b::192.0.2.33')).toEqual([0, 0x64, 0xff, 0x9b, ...Array(8).fill(0), 192, 0, 2, 33]);
    // Linear on hostile input (formerly a polynomial regex): long digit runs finish at once and stay invalid.
    expect(ipv6ToBytes(`::${'0'.repeat(50_000)}.`)).toBeNull();
  });
});
