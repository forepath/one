import type { CollectionProvider } from '@forepath/decabill/backend/util-contributor-host';

import { CollectionProviderFactory } from './collection-provider.factory';

describe('CollectionProviderFactory', () => {
  const provider = (name: string): CollectionProvider =>
    ({ getType: () => 'acme', getDisplayName: () => name, isConfigured: () => true }) as unknown as CollectionProvider;

  it('takes what contributors bring', () => {
    const factory = new CollectionProviderFactory();
    const contributed = provider('Contributor');

    factory.contribute(contributed);

    expect(factory.findProvider('acme')).toBe(contributed);
    expect(factory.getRegisteredTypes()).toEqual(['acme']);
  });

  it('keeps a package of the older variable with the same type', () => {
    const factory = new CollectionProviderFactory();
    const external = provider('Package');

    factory.registerProvider(external);
    factory.contribute(provider('Contributor'));

    expect(factory.findProvider('acme')).toBe(external);
  });
});
