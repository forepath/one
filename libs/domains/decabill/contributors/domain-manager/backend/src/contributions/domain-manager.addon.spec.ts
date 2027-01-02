import { DomainManagerAddon } from './domain-manager.addon';

describe('DomainManagerAddon', () => {
  const lifecycle = { provision: jest.fn(), endContract: jest.fn() };
  const ordering = {};
  const addon = new DomainManagerAddon(lifecycle as never, ordering as never);

  it('delivers domain services and checks their orders', () => {
    expect(addon).toMatchObject({
      key: 'domain-manager',
      serviceKinds: ['domain'],
      integratedCatalogAddon: { key: 'domain-manager', name: 'Domain' },
    });
    expect(addon.ordering).toBe(ordering);
  });

  it('follows the subscription', async () => {
    await addon.provision({ subscriptionId: 's1' } as never);
    await addon.teardown({ subscriptionId: 's1' } as never);

    expect(lifecycle.provision).toHaveBeenCalledWith('s1');
    expect(lifecycle.endContract).toHaveBeenCalledWith('s1');
  });
});
