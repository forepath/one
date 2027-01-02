import { ContainerProjectsApiService } from './container-projects-api.service';

describe('ContainerProjectsApiService', () => {
  const target = { subscriptionId: 'sub-1', itemId: 'item-1', item: { id: 'item-1' }, ownerUserId: 'user-1' };
  const owner = { module: 'application-store', ref: 'inst-1' };
  const actor = { userId: 'user-1' };
  const owned = {
    deployOwned: jest.fn(),
    removeOwned: jest.fn(),
    isLeftOver: jest.fn().mockResolvedValue(true),
    listOwned: jest.fn().mockResolvedValue([{ id: 'p1', name: 'as-shop', ownerRef: 'inst-1', envFile: 'SECRET=1' }]),
    deleteOwnedRows: jest.fn(),
  };
  const api = new ContainerProjectsApiService(owned as never);

  it('passes requests of other add-ons on', async () => {
    const input = { name: 'as-shop', composeYaml: 'services: {}', env: '' };

    await api.deployOwned(target, owner, input, actor);
    await api.removeOwned(target, owner, 'as-shop', { volumes: true }, actor);
    await api.deleteOwnedRows('item-1', 'application-store');

    expect(owned.deployOwned).toHaveBeenCalledWith(target, owner, input, actor);
    expect(owned.removeOwned).toHaveBeenCalledWith(target, owner, 'as-shop', { volumes: true }, actor);
    expect(owned.deleteOwnedRows).toHaveBeenCalledWith('item-1', 'application-store');
    await expect(api.isLeftOver(target, 'as-shop')).resolves.toBe(true);
  });

  it('only shows name and reference of a project, never its files', async () => {
    await expect(api.listOwned('item-1', 'application-store')).resolves.toEqual([
      { name: 'as-shop', ownerRef: 'inst-1' },
    ]);
  });
});
