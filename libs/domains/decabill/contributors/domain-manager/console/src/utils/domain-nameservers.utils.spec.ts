import { areNameserversValid, isNameserver, parseNameservers } from './domain-nameservers.utils';

describe('nameservers', () => {
  it('are read from lines or a list, each one once', () => {
    expect(parseNameservers('A.example, a.example.\nns2.x.example')).toEqual(['a.example', 'ns2.x.example']);
    expect(parseNameservers('  ')).toEqual([]);
  });

  it('are names with a domain', () => {
    expect([isNameserver('ns1.x.example'), isNameserver('ns1'), isNameserver('<b>.x')]).toEqual([true, false, false]);
  });

  it('are two to eight', () => {
    const names = (count: number): string[] => Array.from({ length: count }, (_, index) => `ns${index}.x.example`);

    expect([1, 2, 8, 9].map((count) => areNameserversValid(names(count)))).toEqual([false, true, true, false]);
    expect(areNameserversValid(['ns1.x.example', 'ns2'])).toBe(false);
  });
});
