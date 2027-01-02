import { domainConfirmationTexts, domainUpdateNotice } from './domain-confirmations.labels';

describe('texts of changes', () => {
  it('ask before each change with the name of the domain', () => {
    const texts = (['renew', 'zone', 'dnssecOff'] as const).map((kind) => domainConfirmationTexts(kind, 'a.com'));

    expect(texts.every(({ message }) => message.includes('a.com'))).toBe(true);
    expect(new Set(texts.map(({ confirm }) => confirm)).size).toBe(3);
  });

  it('say what was done', () => {
    expect(domainUpdateNotice({ kind: 'refresh' })).toBe('Domain checked.');
    expect(domainUpdateNotice({ kind: 'renew' })).toBe('Domain renewed.');
    expect(domainUpdateNotice({ kind: 'retry', input: {} })).toBe('The order is sent again.');
    expect(domainUpdateNotice({ kind: 'setDnssec', input: { enabled: true } })).toBe('DNSSEC is on.');
    expect(domainUpdateNotice({ kind: 'setDnssec', input: { enabled: false } })).toBe('Domain changed.');
    expect(domainUpdateNotice({ kind: 'setSwitch', setting: 'lock', enabled: true })).toBe('Domain changed.');
  });
});
