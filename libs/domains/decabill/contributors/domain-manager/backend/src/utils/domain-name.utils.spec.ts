import {
  displayDomainName,
  isRegistrableName,
  normalizeDomainName,
  normalizeNameservers,
  normalizeTld,
  planTlds,
  sameNameservers,
  tldCandidates,
} from './domain-name.utils';

describe('names of domains', () => {
  it('are stored in punycode and shown readable', () => {
    expect(normalizeDomainName('Müller.DE')).toBe('xn--mller-kva.de');
    expect(displayDomainName('xn--mller-kva.de')).toBe('müller.de');
    expect(normalizeDomainName('no domain')).toBeNull();
  });

  it('have the longest ending first', () => {
    expect(tldCandidates('a.co.uk')).toEqual(['co.uk', 'uk']);
    expect(isRegistrableName('a.co.uk', 'co.uk')).toBe(true);
    expect(isRegistrableName('a.co.uk', 'uk')).toBe(false);
  });

  it('read the endings of a plan from a list or a text', () => {
    expect(normalizeTld(' .COM. ')).toBe('com');
    expect(planTlds({ domainTlds: '.com, net;org com' })).toEqual(['com', 'net', 'org']);
    expect(planTlds({ domainTlds: ['com', 5, ''] })).toEqual(['com']);
    expect(planTlds(null)).toEqual([]);
  });

  it('accept nameservers once and refuse all when one is wrong', () => {
    expect(normalizeNameservers('NS1.example.org, ns1.example.org ns2.example.org')).toEqual([
      'ns1.example.org',
      'ns2.example.org',
    ]);
    expect(normalizeNameservers(['ns1.example.org', 'not valid'])).toBeNull();
    expect(normalizeNameservers([5])).toBeNull();
    expect(normalizeNameservers(undefined)).toEqual([]);
  });

  it('compare nameservers without order, case and trailing dots', () => {
    expect(sameNameservers(['a.example.', 'B.example'], ['b.example', 'a.example'])).toBe(true);
    expect(sameNameservers([], [])).toBe(false);
  });
});
