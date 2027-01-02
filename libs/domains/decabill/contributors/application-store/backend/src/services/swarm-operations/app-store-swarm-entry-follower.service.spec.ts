import { SwarmChangeConflict } from '../../utils/swarms/swarm-change-conflict.utils';

import { AppStoreSwarmEntryFollowerService } from './app-store-swarm-entry-follower.service';

describe('AppStoreSwarmEntryFollowerService', () => {
  const app = {
    id: 'app',
    swarmId: 'swarm',
    repositoryId: 'repo',
    lastDeployedAt: new Date(0),
    status: 'running',
    envFile: 'ADDRESS=old',
    composeYaml: 'a',
    routes: [],
  };
  const setup = (env = 'ADDRESS=new') => {
    const entry = { swarmId: 'swarm', generation: 2, asAdmin: false, follow: ['app'] };
    const operations = { findOpenByInstallation: jest.fn(async (): Promise<object | null> => null) };
    const entries = { listAll: async () => [entry], patch: jest.fn(async () => true) };
    const changes = { begin: jest.fn() };
    const follower = new AppStoreSwarmEntryFollowerService(
      operations as never,
      entries as never,
      changes as never,
      {
        find: async () => ({}),
        scope: async () => ({ installations: [app] }),
        entryService: async () => null,
      } as never,
      { requireVersion: async () => ({ manifest: {}, composeYaml: 'a' }) } as never,
      { plan: async () => ({ env, composeYaml: 'a', routes: [] }), owner: () => ({}) } as never,
    );

    return { operations, entries, changes, follower };
  };

  it('changes an application that knows the former address', async () => {
    const { changes, entries, follower } = setup();

    await expect(follower.followEntries()).resolves.toBe(true);
    expect(changes.begin).toHaveBeenCalledWith(
      expect.objectContaining({ installationId: 'app', entryGeneration: 2, patch: expect.any(Object) }),
    );
    expect(entries.patch).toHaveBeenCalledWith(expect.anything(), { follow: [] });
  });

  it('leaves others alone and crosses them off', async () => {
    const { changes, entries, follower } = setup('ADDRESS=old');

    await expect(follower.followEntries()).resolves.toBe(false);
    expect(changes.begin).not.toHaveBeenCalled();
    expect(entries.patch).toHaveBeenCalledWith(expect.anything(), { follow: [] });
  });

  it('comes back to an application that is being changed', async () => {
    const open = setup();
    const busy = setup();

    open.operations.findOpenByInstallation.mockResolvedValue({});
    busy.changes.begin.mockRejectedValue(new SwarmChangeConflict('busy'));

    await expect(open.follower.followEntries()).resolves.toBe(false);
    await expect(busy.follower.followEntries()).resolves.toBe(false);
    expect(open.entries.patch).not.toHaveBeenCalled();
    expect(busy.entries.patch).not.toHaveBeenCalled();
  });
});
