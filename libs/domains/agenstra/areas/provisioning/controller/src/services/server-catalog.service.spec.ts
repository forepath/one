import { createProvider } from '../testing/provisioning-provider.testing';

import { ServerCatalogService } from './server-catalog.service';
import { ServerProvidersService } from './server-providers.service';

describe('ServerCatalogService', () => {
  const provider = createProvider();
  const providers = new ServerProvidersService({} as never);
  const catalog = new ServerCatalogService(providers);

  beforeAll(() => {
    providers.add(provider);
    providers.add(createProvider({ type: 'incomplete', isConfigured: () => false }));
  });

  it('lists providers with complete credentials', () => {
    expect(catalog.listProviders()).toEqual([{ type: 'acme', displayName: 'ACME' }]);
  });

  it('asks the provider for types, with and without a location', async () => {
    const types = [{ id: 't', name: 'T', cores: 1, memory: 2, disk: 20 }];

    provider.getServerTypes.mockResolvedValue(types);

    await expect(catalog.listServerTypes('acme', 'x1')).resolves.toBe(types);
    await catalog.listServerTypes('acme', '');
    expect(provider.getServerTypes.mock.calls).toEqual([[{ location: 'x1' }], [undefined]]);
  });

  it('asks the provider for locations', async () => {
    const locations = [{ id: 'x1', name: 'Example town' }];

    provider.getLocations.mockResolvedValue(locations);

    await expect(catalog.listLocations('acme')).resolves.toBe(locations);
  });

  it('refuses a provider without credentials', async () => {
    await expect(catalog.listServerTypes('incomplete')).rejects.toThrow("'incomplete' is not available");
    await expect(catalog.listLocations('incomplete')).rejects.toThrow('Available types: acme');
  });
});
