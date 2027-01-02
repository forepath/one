import {
  looksLikeAddress,
  looksLikeBondName,
  looksLikePort,
  looksLikeVlanName,
  parseOptionalInt,
} from './network-inputs.utils';

describe('network inputs', () => {
  it('recognise addresses and ports', () => {
    expect(looksLikeAddress('10.0.0.0/8')).toBe(true);
    expect(looksLikeAddress('2001:db8::1')).toBe(true);
    expect(looksLikeAddress('example.com')).toBe(false);
    expect(looksLikePort('')).toBe(true);
    expect(looksLikePort('8000-8100')).toBe(true);
    expect(looksLikePort('90-80')).toBe(false);
    expect(looksLikePort('70000')).toBe(false);
  });

  it('validate names and numbers', () => {
    expect(looksLikeBondName('bond1')).toBe(true);
    expect(looksLikeBondName('Bond 1')).toBe(false);
    expect(looksLikeVlanName('eth0.100')).toBe(true);
    expect(looksLikeVlanName('a;b')).toBe(false);
    expect(parseOptionalInt('', 1, 10)).toBeUndefined();
    expect(parseOptionalInt('5', 1, 10)).toBe(5);
    expect(parseOptionalInt('11', 1, 10)).toBeNull();
    expect(parseOptionalInt('x', 1, 10)).toBeNull();
  });
});
