import {
  isValidDnsTtl,
  isWithinRoot,
  normalizeDnsRecordContent,
  normalizeZoneName,
  resolveRecordName,
  toRelativeRecordName,
  validateCustomSubdomainLabel,
} from './dns-name.utils';

describe('dns-name.utils', () => {
  describe('normalizeZoneName', () => {
    it('normalizes case, trailing dot and IDN', () => {
      expect(normalizeZoneName(' Example.COM. ')).toBe('example.com');
      expect(normalizeZoneName('bücher.de')).toBe('xn--bcher-kva.de');
    });

    it.each(['', 'com', 'exa mple.com', 'http://example.com', 'a..b', '-bad.com', '1.2.3.4', 'user@example.com', null])(
      'rejects %p',
      (value) => {
        expect(normalizeZoneName(value as string)).toBeNull();
      },
    );
  });

  describe('resolveRecordName', () => {
    const root = 'acme.spirde.com';

    it('resolves relative names, @ and absolute names within the root', () => {
      expect(resolveRecordName('@', root)).toBe(root);
      expect(resolveRecordName('', root)).toBe(root);
      expect(resolveRecordName('www', root)).toBe('www.acme.spirde.com');
      expect(resolveRecordName('WWW.Acme.Spirde.com', root)).toBe('www.acme.spirde.com');
      expect(resolveRecordName('api.acme.spirde.com.', root)).toBe('api.acme.spirde.com');
      expect(resolveRecordName('_acme-challenge', root)).toBe('_acme-challenge.acme.spirde.com');
      expect(resolveRecordName('_sip._tcp', root)).toBe('_sip._tcp.acme.spirde.com');
      expect(resolveRecordName('*', root)).toBe('*.acme.spirde.com');
    });

    it('never leaves the root subtree', () => {
      expect(resolveRecordName('other.spirde.com.', root)).toBeNull();
      expect(resolveRecordName('spirde.com.', root)).toBeNull();
      expect(resolveRecordName('evilacme.spirde.com.', root)).toBeNull();
      expect(resolveRecordName('x.notacme.spirde.com.', root)).toBeNull();
      expect(resolveRecordName('..', root)).toBeNull();
      expect(resolveRecordName('a..b', root)).toBeNull();
    });

    it('rejects malformed labels and inner wildcards', () => {
      expect(resolveRecordName('a.*', root)).toBeNull();
      expect(resolveRecordName('-x', root)).toBeNull();
      expect(resolveRecordName('a b', root)).toBeNull();
      expect(resolveRecordName('a/b', root)).toBeNull();
      expect(resolveRecordName(`${'a'.repeat(64)}`, root)).toBeNull();
    });
  });

  it('isWithinRoot respects label boundaries', () => {
    expect(isWithinRoot('a.example.com', 'example.com')).toBe(true);
    expect(isWithinRoot('example.com', 'example.com')).toBe(true);
    expect(isWithinRoot('badexample.com', 'example.com')).toBe(false);
  });

  it('toRelativeRecordName', () => {
    expect(toRelativeRecordName('example.com', 'example.com')).toBe('@');
    expect(toRelativeRecordName('www.example.com', 'example.com')).toBe('www');
  });

  describe('validateCustomSubdomainLabel', () => {
    it('accepts plain labels (lower-cased)', () => {
      expect(validateCustomSubdomainLabel('Acme-Shop')).toEqual({ label: 'acme-shop' });
    });

    it.each(['ab', 'www', 'ns1', 'mx2', 'admin', 'a--b', '-ab', 'ab-', 'a.b', 'xn--abc', '_x', ''])(
      'rejects %p',
      (label) => {
        expect('error' in validateCustomSubdomainLabel(label)).toBe(true);
      },
    );
  });

  describe('normalizeDnsRecordContent', () => {
    it('validates addresses', () => {
      expect(normalizeDnsRecordContent('A', '1.2.3.4')).toEqual({ content: '1.2.3.4' });
      expect('error' in normalizeDnsRecordContent('A', '::1')).toBe(true);
      expect(normalizeDnsRecordContent('AAAA', '2001:DB8::1')).toEqual({ content: '2001:db8::1' });
      expect('error' in normalizeDnsRecordContent('AAAA', '1.2.3.4')).toBe(true);
    });

    it('normalizes host name targets', () => {
      expect(normalizeDnsRecordContent('CNAME', 'Target.Example.com.')).toEqual({ content: 'target.example.com' });
      expect('error' in normalizeDnsRecordContent('CNAME', 'not a host')).toBe(true);
      expect('error' in normalizeDnsRecordContent('CNAME', 'localhost')).toBe(true);
    });

    it('requires MX / SRV priorities', () => {
      expect(normalizeDnsRecordContent('MX', 'mail.example.com', 10)).toEqual({
        content: 'mail.example.com',
        priority: 10,
      });
      expect('error' in normalizeDnsRecordContent('MX', 'mail.example.com')).toBe(true);
      expect(normalizeDnsRecordContent('SRV', '5 5060 sip.example.com', 1)).toEqual({
        content: '5 5060 sip.example.com',
        priority: 1,
      });
      expect('error' in normalizeDnsRecordContent('SRV', '5 0 sip.example.com', 1)).toBe(true);
    });

    it('validates CAA', () => {
      expect(normalizeDnsRecordContent('CAA', '0 issue "letsencrypt.org"')).toEqual({
        content: '0 issue "letsencrypt.org"',
      });
      expect('error' in normalizeDnsRecordContent('CAA', '0 bogus "x"')).toBe(true);
    });

    it('rejects control characters and empty content', () => {
      expect('error' in normalizeDnsRecordContent('TXT', 'a\nb')).toBe(true);
      expect('error' in normalizeDnsRecordContent('TXT', '   ')).toBe(true);
      expect(normalizeDnsRecordContent('TXT', 'v=spf1 -all')).toEqual({ content: 'v=spf1 -all' });
    });
  });

  it('isValidDnsTtl', () => {
    expect(isValidDnsTtl(1)).toBe(true);
    expect(isValidDnsTtl(60)).toBe(true);
    expect(isValidDnsTtl(30)).toBe(false);
    expect(isValidDnsTtl(86_401)).toBe(false);
    expect(isValidDnsTtl(1.5)).toBe(false);
  });
});
