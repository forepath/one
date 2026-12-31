import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('domain manager module', () => {
  it('has a page for domains and one for their contacts in both areas', async () => {
    const domains = { isVisible: jest.fn().mockResolvedValue(true) };
    const [module] = createBuiltinAddonModules({ domains } as never);
    const entries = module.navigationEntries ?? [];

    expect(entries.map(({ area, id }) => `${area}:${id}`)).toEqual([
      'customer:registered-domains',
      'customer:domain-contacts',
      'admin:registered-domains',
      'admin:domain-contacts',
    ]);
    await expect(entries[1].isVisible?.({ userId: 'u1', isAdmin: false } as never)).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenLastCalledWith('u1');
    await expect(entries[3].isVisible?.({ userId: 'u1', isAdmin: false } as never)).resolves.toBe(false);
    await expect(entries[3].isVisible?.({ userId: 'u1', isAdmin: true } as never)).resolves.toBe(true);
    expect(domains.isVisible).toHaveBeenLastCalledWith();
  });

  it('has no pages without its services', () => {
    expect(createBuiltinAddonModules()[0].navigationEntries).toEqual([]);
  });
});
