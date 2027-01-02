import { ContainerManagerAddon } from './container-manager.addon';

describe('ContainerManagerAddon', () => {
  const docker = { startEnsureDocker: jest.fn() };
  const failures = { notifyCollectionFailed: jest.fn() };
  const queries = { swarmOfService: jest.fn() };
  const nodes = { forgetService: jest.fn() };
  const teardown = { leaveForTeardown: jest.fn() };
  const addon = new ContainerManagerAddon(
    docker as never,
    failures as never,
    queries as never,
    nodes as never,
    teardown as never,
  );
  const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' } as never;

  beforeEach(() => jest.clearAllMocks());

  it('is an integrated add-on for the built-in images, without a plan hook', () => {
    expect(addon.key).toBe('container-manager');
    expect(addon.integratedCatalogAddon).toEqual(
      expect.objectContaining({
        key: 'container-manager',
        name: 'Containers',
        compatibleOsImages: expect.arrayContaining(['ubuntu>=22.04', 'debian>=12']),
      }),
    );
    expect(addon).not.toHaveProperty('onPlanSaved');
  });

  it('sets Docker up in the background and reports a failure as a failed collection', async () => {
    await addon.provision(ctx);

    const [target, onFailure] = docker.startEnsureDocker.mock.calls[0];
    const error = new Error('no space');

    expect(target).toBe(ctx);
    expect(failures.notifyCollectionFailed).not.toHaveBeenCalled();
    await onFailure(error);
    expect(failures.notifyCollectionFailed).toHaveBeenCalledWith('sub-1', 'item-1', error);
  });

  it('stays on servers that are part of a swarm', async () => {
    queries.swarmOfService.mockResolvedValueOnce({ id: 'swarm-1', name: 'prod' }).mockResolvedValueOnce(null);

    await expect(addon.guards.canDeactivate(ctx)).resolves.toMatchObject({
      allowed: false,
      code: 'CONTAINER_SWARM_IN_USE',
    });
    await expect(addon.guards.canDeactivate(ctx)).resolves.toEqual({ allowed: true });
  });

  it('leaves the swarm when the service ends and forgets plans when only the add-on goes', async () => {
    await addon.teardown({ ...(ctx as object), teardownReason: 'subscription-teardown' } as never);
    expect(teardown.leaveForTeardown).toHaveBeenCalledWith('item-1');
    expect(nodes.forgetService).not.toHaveBeenCalled();

    await addon.teardown({ ...(ctx as object), teardownReason: 'addon-removed' } as never);
    expect(nodes.forgetService).toHaveBeenCalledWith('item-1');
    expect(teardown.leaveForTeardown).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a server', async () => {
    await addon.teardown({ subscriptionId: 'sub-1', teardownReason: 'subscription-teardown' } as never);

    expect(teardown.leaveForTeardown).not.toHaveBeenCalled();
    expect(nodes.forgetService).not.toHaveBeenCalled();
  });
});
