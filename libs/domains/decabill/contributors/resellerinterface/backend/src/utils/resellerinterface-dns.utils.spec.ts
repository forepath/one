import { toFields } from './resellerinterface-dns.utils';

describe('toFields', () => {
  const input = { type: 'A' as const, name: 'www.example.de', content: '192.0.2.1', ttl: 1 };

  it('leaves an automatic lifetime to the interface', () => {
    expect(toFields(input)).toEqual({ type: 'A', name: 'www.example.de', content: '192.0.2.1' });
    expect(toFields({ ...input, ttl: 300 })).toMatchObject({ ttl: 300 });
  });

  it('always sends a priority where the type needs one', () => {
    expect(toFields({ ...input, type: 'MX' })).toMatchObject({ priority: 10 });
    expect(toFields({ ...input, type: 'SRV' })).toMatchObject({ priority: 0 });
    expect(toFields({ ...input, type: 'MX', priority: 5 })).toMatchObject({ priority: 5 });
  });
});
