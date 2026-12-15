import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';
import { ProviderModuleRegistryService } from './provider-module-registry.service';
import { ProviderRegistryService } from './provider-registry.service';

describe('ProviderCatalogDispatchService', () => {
  it('returns empty catalog lists for unknown providers', async () => {
    const modules = new ProviderModuleRegistryService();
    const metadata = new ProviderRegistryService();
    const dispatch = new ProviderCatalogDispatchService(modules, metadata);

    await expect(dispatch.getLocations('unknown')).resolves.toEqual([]);
    await expect(dispatch.getServerTypes('unknown')).resolves.toEqual([]);
    await expect(dispatch.checkAvailability('unknown', 'fsn1', 'cx11')).resolves.toEqual({ isAvailable: true });
  });

  it('delegates catalog and availability hooks to the registered module', async () => {
    const modules = new ProviderModuleRegistryService();
    const metadata = new ProviderRegistryService();
    const module = {
      id: 'hetzner',
      collectMeters: async () => [],
      getLocations: jest.fn().mockResolvedValue([{ id: 'fsn1', name: 'Falkenstein' }]),
      getServerTypes: jest.fn().mockResolvedValue([{ id: 'cx11', name: 'CX11', cores: 1, memory: 2, disk: 20 }]),
      checkAvailability: jest.fn().mockResolvedValue({ isAvailable: false, reason: 'Sold out' }),
    };

    modules.register(module);
    const dispatch = new ProviderCatalogDispatchService(modules, metadata);

    await expect(dispatch.getLocations('hetzner')).resolves.toEqual([{ id: 'fsn1', name: 'Falkenstein' }]);
    await expect(dispatch.getServerTypes('hetzner')).resolves.toEqual([
      { id: 'cx11', name: 'CX11', cores: 1, memory: 2, disk: 20 },
    ]);
    await expect(dispatch.checkAvailability('hetzner', 'fsn1', 'cx11')).resolves.toEqual({
      isAvailable: false,
      reason: 'Sold out',
    });
  });

  it('detects provisioning-capable providers', () => {
    const modules = new ProviderModuleRegistryService();
    const metadata = new ProviderRegistryService();

    modules.register({ id: 'hetzner', collectMeters: async () => [], provision: async () => ({ serverId: '1' }) });
    modules.register({ id: 'meter-only', collectMeters: async () => [] });
    metadata.register({ id: 'hetzner', displayName: 'Hetzner' });

    const dispatch = new ProviderCatalogDispatchService(modules, metadata);

    expect(dispatch.requiresProvisioning('hetzner')).toBe(true);
    expect(dispatch.requiresProvisioning('meter-only')).toBe(false);
    expect(dispatch.hasRegisteredMetadata('hetzner')).toBe(true);
  });
  describe('OS images', () => {
    const image = {
      id: 'ubuntu-26.04',
      providerImage: 'ubuntu-26.04',
      distribution: 'ubuntu',
      version: '26.04',
      label: 'Ubuntu 26.04',
      architectures: ['x86'],
    };

    function setup(options: { flag?: boolean; hook?: boolean }) {
      const modules = new ProviderModuleRegistryService();
      const metadata = new ProviderRegistryService();
      const getOsImages = jest.fn().mockResolvedValue([image]);

      modules.register({
        id: 'hetzner',
        collectMeters: async () => [],
        ...(options.hook ? { getOsImages } : {}),
      } as never);
      metadata.register({
        id: 'hetzner',
        displayName: 'Hetzner',
        ...(options.flag ? { supportsOsImageSelection: true } : {}),
      });

      return { dispatch: new ProviderCatalogDispatchService(modules, metadata), getOsImages };
    }

    it('delegates getOsImages when flag and hook are present', async () => {
      const { dispatch, getOsImages } = setup({ flag: true, hook: true });

      expect(dispatch.supportsOsImageSelection('hetzner')).toBe(true);
      expect(dispatch.supportsOsImageSelection(' hetzner ')).toBe(true);
      await expect(dispatch.getOsImages('hetzner', { HETZNER_API_TOKEN: 't' })).resolves.toEqual([image]);
      expect(getOsImages).toHaveBeenCalledWith({ HETZNER_API_TOKEN: 't' });
    });

    it('fails closed when the flag is missing', async () => {
      const { dispatch, getOsImages } = setup({ flag: false, hook: true });

      expect(dispatch.supportsOsImageSelection('hetzner')).toBe(false);
      await expect(dispatch.getOsImages('hetzner')).resolves.toEqual([]);
      expect(getOsImages).not.toHaveBeenCalled();
    });

    it('fails closed when the hook is missing', async () => {
      const { dispatch } = setup({ flag: true, hook: false });

      expect(dispatch.supportsOsImageSelection('hetzner')).toBe(false);
      await expect(dispatch.getOsImages('hetzner')).resolves.toEqual([]);
    });

    it('returns false / empty for unknown or empty provider ids', async () => {
      const { dispatch } = setup({ flag: true, hook: true });

      expect(dispatch.supportsOsImageSelection('unknown')).toBe(false);
      expect(dispatch.supportsOsImageSelection('')).toBe(false);
      expect(dispatch.supportsOsImageSelection(null)).toBe(false);
      expect(dispatch.supportsOsImageSelection(undefined)).toBe(false);
      await expect(dispatch.getOsImages('unknown')).resolves.toEqual([]);
    });
  });
});
