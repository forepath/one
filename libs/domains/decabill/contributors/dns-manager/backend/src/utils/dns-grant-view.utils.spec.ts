import { rootOfGrant, toGrantView } from './dns-grant-view.utils';

const ZONE = { id: 'zone-1', name: 'example.org', providerType: 'mock' };
const grant = (overrides: object = {}) =>
  ({ id: 'grant-1', scope: 'subdomain', label: 'acme', access: 'write', zone: ZONE, ...overrides }) as never;
const hosting = { requireProviderOrNull: () => null };

describe('rootOfGrant', () => {
  it('is the domain or the subdomain', () => {
    expect(rootOfGrant(grant(), ZONE as never)).toBe('acme.example.org');
    expect(rootOfGrant(grant({ scope: 'zone' }), ZONE as never)).toBe('example.org');
  });
});

describe('toGrantView', () => {
  it('lets customers write only with the access, and only while no other service locks the domain', () => {
    expect(toGrantView(grant(), hosting, false).writable).toBe(true);
    expect(toGrantView(grant(), hosting, false, true).writable).toBe(false);
    expect(toGrantView(grant({ access: 'read' }), hosting, false).writable).toBe(false);
    expect(toGrantView(grant({ access: 'read' }), hosting, true, true).writable).toBe(true);
  });

  it('falls back to the key of an unknown provider', () => {
    expect(toGrantView(grant(), hosting, false).zone).toMatchObject({ providerName: 'mock', nameservers: [] });
  });

  it('needs the zone', () => {
    expect(() => toGrantView(grant({ zone: undefined }), hosting, false)).toThrow('has no zone loaded');
  });
});
