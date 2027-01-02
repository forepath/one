import {
  assertAddress,
  assertCidr,
  assertEndpoint,
  assertInteger,
  assertInterfaceName,
} from './interconnect-assertions.utils';

describe('interconnect-assertions.utils', () => {
  it('lets only checked values into files of a server', () => {
    expect(assertInteger(5, 1, 10, 'port')).toBe(5);
    expect(assertAddress('10.0.0.1', 'address')).toBe('10.0.0.1');
    expect(assertCidr('10.0.0.0/24', 'range')).toBe('10.0.0.0/24');
    expect(assertCidr('10.0.0.1/24', 'range', true)).toBe('10.0.0.1/24');
    expect(() => assertInterfaceName('dic-0a1b2c3d')).not.toThrow();
  });

  it.each([
    () => assertInteger(11, 1, 10, 'port'),
    () => assertInteger(null, 1, 10, 'port'),
    () => assertAddress('10.0.0.0/24', 'address'),
    () => assertAddress(null, 'address'),
    () => assertCidr('10.0.0.1/24', 'range'),
    () => assertInterfaceName('eth0; reboot'),
    () => assertEndpoint('host;x:1'),
    () => assertEndpoint('10.0.0.1:70000'),
  ])('refuses everything else (%#)', (check) => {
    expect(check).toThrow(/^Invalid/);
  });

  it('writes endpoints with a port', () => {
    expect(assertEndpoint(null)).toBe('-');
    expect(assertEndpoint('10.0.0.1:51820')).toBe('10.0.0.1:51820');
    expect(assertEndpoint('[2001:db8::1]:51820')).toBe('[2001:db8::1]:51820');
    expect(assertEndpoint('vpn.example.com:51820')).toBe('vpn.example.com:51820');
  });
});
