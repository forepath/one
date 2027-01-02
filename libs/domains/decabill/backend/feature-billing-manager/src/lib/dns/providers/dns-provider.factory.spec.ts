import type { DnsProvider } from '@forepath/decabill/backend/util-contributor-host';

import { DnsProviderFactory } from './dns-provider.factory';

describe('DnsProviderFactory', () => {
  const provider = (name: string): DnsProvider =>
    ({ getType: () => 'acme', getDisplayName: () => name, isConfigured: () => true }) as unknown as DnsProvider;

  it('takes what contributors bring', () => {
    const factory = new DnsProviderFactory();
    const contributed = provider('Contributor');

    factory.contribute(contributed);

    expect(factory.findProvider('acme')).toBe(contributed);
    expect(factory.getRegisteredTypes()).toEqual(['acme']);
  });

  it('keeps a package of the older variable with the same type', () => {
    const factory = new DnsProviderFactory();
    const external = provider('Package');

    factory.registerProvider(external);
    factory.contribute(provider('Contributor'));

    expect(factory.findProvider('acme')).toBe(external);
  });
});
