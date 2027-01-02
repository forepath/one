import { generateHostnameCandidate, generateNameCandidate, isValidSubdomainHostname } from './hostnames.utils';

describe('hostnames', () => {
  it('generates readable names without dots', () => {
    for (let i = 0; i < 50; i += 1) {
      const hostname = generateHostnameCandidate();

      expect(hostname).toMatch(/^[a-z]+-[a-z]+-[a-z0-9]{5}$/);
      expect(isValidSubdomainHostname(hostname)).toBe(true);
    }

    expect(generateNameCandidate()).toMatch(/^[a-z]+-[a-z]+$/);
  });

  it('accepts one level with lower-case letters, digits and dashes only', () => {
    expect(isValidSubdomainHostname('brave-otter-1')).toBe(true);

    for (const name of ['', 'a.b', 'Brave', 'a_b', 'a b', 'a'.repeat(129)]) {
      expect(isValidSubdomainHostname(name)).toBe(false);
    }

    expect(isValidSubdomainHostname(undefined as never)).toBe(false);
  });
});
