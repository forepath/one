import { compareSemVer, isSemVer, isValidRange, satisfiesRange } from './version';

describe('versions', () => {
  it('parses and orders versions with prereleases', () => {
    expect(isSemVer('1.2.3')).toBe(true);
    expect(isSemVer('01.2.3')).toBe(false);
    expect(isSemVer('1.2')).toBe(false);
    expect(compareSemVer('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareSemVer('1.0.0-beta.2', '1.0.0')).toBeLessThan(0);
    expect(compareSemVer('1.0.0-beta.10', '1.0.0-beta.2')).toBeGreaterThan(0);
  });

  it('matches ranges', () => {
    expect(satisfiesRange('1.4.0', '>=1.0.0 <2.0.0')).toBe(true);
    expect(satisfiesRange('2.0.0', '>=1.0.0 <2.0.0')).toBe(false);
    expect(satisfiesRange('1.9.0', '^1.2.0')).toBe(true);
    expect(satisfiesRange('1.3.0', '~1.2.0')).toBe(false);
    expect(satisfiesRange('0.3.1', '^0.3.0')).toBe(true);
    expect(satisfiesRange('0.4.0', '^0.3.0')).toBe(false);
    expect(satisfiesRange('3.1.4', '3.x')).toBe(true);
    expect(satisfiesRange('9.0.0', '*')).toBe(true);
    expect(isValidRange('>= 1')).toBe(false);
    expect(satisfiesRange('1.0.0', 'garbage')).toBe(false);
  });
});
