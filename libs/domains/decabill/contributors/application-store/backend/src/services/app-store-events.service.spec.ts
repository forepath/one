import { AppStoreEventsService } from './app-store-events.service';

const installation = (more: object = {}) =>
  ({
    id: 'app',
    subscriptionId: 'sub',
    subscriptionItemId: 'item',
    swarmId: null,
    userId: 'user',
    app: 'shop',
    name: 'one',
    version: '1.0.0',
    values: { SECRET: 'x' },
    ...more,
  }) as never;

describe('AppStoreEventsService', () => {
  const setup = () => {
    const host = { publish: jest.fn(), resolve: jest.fn(async () => undefined) };

    return { host, events: new AppStoreEventsService(host as never) };
  };

  it('tells the owner, without values of the application', () => {
    const { host, events } = setup();
    const email = { userId: 'user', context: {} };

    events.installation('app_installation.failed', installation(), { operation: 'update', errorMessage: 'x' }, email);

    expect(host.publish).toHaveBeenCalledWith(
      'app_installation.failed',
      {
        installationId: 'app',
        subscriptionId: 'sub',
        itemId: 'item',
        app: 'shop',
        name: 'one',
        version: '1.0.0',
        operation: 'update',
        errorMessage: 'x',
      },
      'user',
      email,
    );
  });

  it('names the swarm in the place of a service', () => {
    const { host, events } = setup();

    events.installationTakenDown(installation({ swarmId: 'swarm', subscriptionId: null }), 'r'.repeat(600));

    expect(host.publish.mock.calls[0][1]).toMatchObject({ swarmId: 'swarm', reason: 'r'.repeat(500) });
  });

  it('tells the staff about repositories', () => {
    const { host, events } = setup();
    const repository = { id: 'r1', name: 'ours', resolvedCommit: 'abc' } as never;

    events.repositorySynced(repository, { apps: 1, versions: 2, installable: 2 });
    events.repositorySyncFailed(repository, 'no branch');

    expect(host.publish.mock.calls.map(([type, , userId]) => [type, userId])).toEqual([
      ['app_repository.synced', undefined],
      ['app_repository.sync_failed', undefined],
    ]);
  });

  it('never fails a change', async () => {
    const { host, events } = setup();

    await events.recovered(installation());
    expect(host.resolve).toHaveBeenCalledWith('app_installation.failed', { installationId: 'app' });

    host.resolve.mockRejectedValue(new Error('down'));
    host.publish.mockImplementation(() => {
      throw new Error('down');
    });

    await expect(events.recovered(installation())).resolves.toBeUndefined();
    expect(() => events.installation('app_installation.installed', installation())).not.toThrow();
  });
});
