import { ContainerSwarmReleaseProvider } from './container-swarm-release.provider';

describe('ContainerSwarmReleaseProvider', () => {
  it('lets a server leave its swarms', async () => {
    const teardown = { leaveForTeardown: jest.fn().mockResolvedValue(undefined) };

    await new ContainerSwarmReleaseProvider(teardown as never).releaseServer('item-1');
    expect(teardown.leaveForTeardown).toHaveBeenCalledWith('item-1');
  });
});
