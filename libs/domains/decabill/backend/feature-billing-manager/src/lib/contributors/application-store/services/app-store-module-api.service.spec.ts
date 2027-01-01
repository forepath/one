import { AppStoreModuleApi } from './app-store-module-api.service';

describe('AppStoreModuleApi.ownsProject', () => {
  const SWARM = 'swarm-1';
  const setup = (world: {
    onServer?: string[];
    app?: { swarmId: string | null; subscriptionItemId?: string; webServer?: object; gateways?: object };
    entries?: string[];
    cleanups?: string[];
  }) =>
    new AppStoreModuleApi(
      {
        findByItem: async (itemId: string) => (itemId === 'item-1' ? (world.onServer ?? []).map((id) => ({ id })) : []),
        findById: async () => world.app ?? null,
      } as never,
      { findByServer: async () => (world.entries ?? []).map((swarmId) => ({ swarmId })) } as never,
      { gatewaysOn: async () => world.cleanups ?? [] } as never,
    );
  const ID = '00000000-0000-4000-8000-000000000001';
  const gateway = 'decabill-web-00000000000040008000000000000001';

  it('knows the installations of this server, and no others', async () => {
    await expect(setup({ onServer: ['a'] }).ownsProject('item-1', 'as-shop', ['a'])).resolves.toBe(true);
    await expect(setup({ onServer: ['a'] }).ownsProject('item-1', 'as-shop', ['gone', 'a'])).resolves.toBe(true);
    await expect(setup({ onServer: ['a'] }).ownsProject('item-1', 'as-shop', ['gone'])).resolves.toBe(false);
    // The same application on its own server; here is only a copy that a backup brought.
    await expect(
      setup({ onServer: ['a'], app: { swarmId: null, subscriptionItemId: 'item-1' } }).ownsProject(
        'item-2',
        'as-shop',
        ['a'],
      ),
    ).resolves.toBe(false);
  });

  it('knows the gateways of swarms whose addresses lead here, and those that still have to go', async () => {
    const app = { swarmId: SWARM, gateways: {} };

    for (const world of [
      { app, entries: [SWARM] },
      { app: { ...app, webServer: { itemId: 'item-1' } } },
      { app: { ...app, gateways: { 'item-1': 'hash' } } },
      { cleanups: [ID] },
    ]) {
      await expect(setup(world).ownsProject('item-1', gateway, [ID])).resolves.toBe(true);
    }

    await expect(setup({}).ownsProject('item-1', gateway, [ID])).resolves.toBe(false);
    await expect(setup({ app, entries: ['swarm-2'] }).ownsProject('item-1', gateway, [ID])).resolves.toBe(false);
    // The reference of a swarm application in a project that is no gateway.
    await expect(setup({ app, entries: [SWARM] }).ownsProject('item-1', 'as-shop', [ID])).resolves.toBe(false);
  });
});
