import type { PostalProvider } from '@forepath/decabill/backend/util-contributor-host';

import { PostalProviderFactory } from './postal-provider.factory';

describe('PostalProviderFactory', () => {
  const provider = (name: string): PostalProvider =>
    ({ getType: () => 'acme', getDisplayName: () => name, isConfigured: () => true }) as unknown as PostalProvider;

  it('takes what contributors bring', () => {
    const factory = new PostalProviderFactory();
    const contributed = provider('Contributor');

    factory.contribute(contributed);

    expect(factory.findProvider('acme')).toBe(contributed);
    expect(factory.getRegisteredTypes()).toEqual(['acme']);
  });

  it('keeps a package of the older variable with the same type', () => {
    const factory = new PostalProviderFactory();
    const external = provider('Package');

    factory.registerProvider(external);
    factory.contribute(provider('Contributor'));

    expect(factory.findProvider('acme')).toBe(external);
  });
});
