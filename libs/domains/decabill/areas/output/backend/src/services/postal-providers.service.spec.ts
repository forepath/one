import type { PostalProvider } from '@forepath/decabill/backend/util-contributor-host';

import { PostalProvidersService } from './postal-providers.service';

describe('PostalProvidersService', () => {
  const provider = (name: string, type = 'acme', isConfigured = true): PostalProvider =>
    ({
      getType: () => type,
      getDisplayName: () => name,
      isConfigured: () => isConfigured,
    }) as unknown as PostalProvider;
  const create = (postalProvider = 'acme') => new PostalProvidersService({ postalProvider } as never);

  it('takes what contributors bring', () => {
    const providers = create();
    const contributed = provider('Contributor');

    providers.contribute(contributed);

    expect(providers.find('acme')).toBe(contributed);
    expect(providers.find('other')).toBeNull();
    expect(providers.list()).toEqual([contributed]);
  });

  it('keeps a package of the older variable with the same type', () => {
    const providers = create();
    const external = provider('Package');

    providers.register(external);
    providers.contribute(provider('Contributor'));

    expect(providers.find('acme')).toBe(external);

    const newer = provider('Newer');

    providers.register(newer);
    expect(providers.list()).toEqual([newer]);
  });

  it('uses the service of the settings once it has its access data', () => {
    const providers = create();

    expect(providers.getAvailability()).toEqual({ available: false, provider: null, providerName: null });

    providers.register(provider('Acme Post', 'acme', false));
    expect(providers.findDefault()).toBeNull();

    providers.register(provider('Acme Post'));
    expect(providers.getAvailability()).toEqual({ available: true, provider: 'acme', providerName: 'Acme Post' });
  });
});
