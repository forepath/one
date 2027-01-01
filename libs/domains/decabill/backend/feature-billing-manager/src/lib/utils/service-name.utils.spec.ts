import { BadRequestException } from '@nestjs/common';

import { registerProviderKind } from './service-kind.utils';
import { domainNameOfItem, normalizeServiceAlias, serviceDefaultName } from './service-name.utils';

describe('service names', () => {
  const server = { configSnapshot: { provider: 'hetzner', domain: 'ignored.example' } };
  const domain = { configSnapshot: { provider: 'names-test-registrar', domain: 'example.com' } };

  beforeAll(() => {
    registerProviderKind('names-test-registrar', 'domain');
  });

  it('uses the domain only for domain services', () => {
    expect(domainNameOfItem(domain as never)).toBe('example.com');
    expect(domainNameOfItem(server as never)).toBeNull();
    expect(serviceDefaultName(domain as never, 'Domain .com')).toBe('example.com');
    expect(serviceDefaultName(server as never, 'Starter')).toBe('Starter');
    expect(serviceDefaultName(server as never, ' ')).toBeNull();
  });

  it('shows international domains readable, as they were named when ordered', () => {
    const idn = { configSnapshot: { provider: 'names-test-registrar', domain: 'xn--mnchen-3ya.example' } };

    expect(domainNameOfItem(idn as never)).toBe('münchen.example');
  });

  it('trims aliases and clears empty ones', () => {
    expect(normalizeServiceAlias('  Shop  ')).toBe('Shop');
    expect(normalizeServiceAlias('   ')).toBeNull();
    expect(normalizeServiceAlias(undefined)).toBeNull();
    expect(normalizeServiceAlias('Büro – 東京 🚀')).toBe('Büro – 東京 🚀');
  });

  it.each(['a\nb', 'a\u0000b', 'a\u202eb', 'a\u2028b', 'x'.repeat(256)])('refuses %j', (alias) => {
    expect(() => normalizeServiceAlias(alias)).toThrow(BadRequestException);
  });
});
