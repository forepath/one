import { AppStoreInstallationViewsService } from './app-store-installation-views.service';

const version = (name: string, more: object = {}) => ({ version: name, installable: true, channel: 'stable', ...more });
const row = (more: object = {}) =>
  ({
    id: 'app',
    subscriptionId: 'sub',
    subscriptionItemId: 'item',
    swarmId: null,
    repositoryId: 'repo',
    app: 'shop',
    version: '1.0.0',
    name: 'one',
    status: 'running',
    values: { SECRET: 'x', GREETING: 'hello', INTERNAL: 'y' },
    outputs: [{ key: 'password', value: 'x', secret: true }],
    bindings: {},
    createdAt: new Date(0),
    ...more,
  }) as never;

describe('AppStoreInstallationViewsService', () => {
  const setup = () => {
    const catalog = {
      getApp: jest.fn(async () => ({
        title: { en: 'Shop' },
        versions: [
          version('2.0.0', { installable: false }),
          version('1.3.0', { channel: 'beta' }),
          version('1.2.0', { targets: ['server'] }),
          version('1.1.0', { targets: ['server', 'swarm'] }),
        ],
      })),
      requireVersion: jest.fn(async () => ({
        manifest: {
          env: [
            { key: 'SECRET', secret: true, generate: {} },
            { key: 'GREETING' },
            { key: 'INTERNAL', editable: 'never' },
          ],
        },
      })),
    };
    const operations = { findOpenByInstallation: jest.fn(async (): Promise<object | null> => null) };
    const access = { serverNames: jest.fn(async () => new Map([['item', 'web-1']])) };
    const swarms = {
      listByIds: jest.fn(async () => [{ id: 'swarm', name: 'Cluster' }]),
      listOwnedStacks: jest.fn(async () => new Map([['app', { id: 'stack', openVolumes: 1, uncheckedServers: [] }]])),
    };
    const views = new AppStoreInstallationViewsService(
      operations as never,
      access as never,
      catalog as never,
      { swarms } as never,
    );

    return { catalog, operations, access, swarms, views };
  };

  it('masks secrets unless they are revealed', async () => {
    const { views } = setup();
    const masked = await views.toDto(row(), false);
    const revealed = await views.toDto(row(), true);

    expect(masked.values['SECRET']).not.toBe('x');
    expect(masked.outputs[0]?.value).not.toBe('x');
    expect(masked.values['GREETING']).toBe('hello');
    expect(revealed.values['SECRET']).toBe('x');
    expect(revealed.outputs[0]?.value).toBe('x');
  });

  it('offers the newest stable version for the place', async () => {
    const { views } = setup();

    await expect(views.toDto(row(), false)).resolves.toMatchObject({ updateAvailable: '1.2.0', serverName: 'web-1' });
    await expect(views.toDto(row({ swarmId: 'swarm', subscriptionItemId: null }), false)).resolves.toMatchObject({
      updateAvailable: '1.1.0',
      target: 'swarm',
      swarm: { name: 'Cluster', stackId: 'stack', openVolumes: 1 },
    });
  });

  it('shows installations of templates that are gone', async () => {
    const { catalog, views } = setup();

    catalog.getApp.mockRejectedValue(new Error('gone'));

    await expect(views.toDto(row({ outputs: {} }), false)).resolves.toMatchObject({
      updateAvailable: null,
      outputs: [],
    });
  });

  it('shows the change that is being made', async () => {
    const { operations, views } = setup();

    operations.findOpenByInstallation.mockResolvedValue({ id: 'op', kind: 'update', status: 'running' });

    await expect(views.toDto(row(), false)).resolves.toMatchObject({
      pendingOperation: { id: 'op', kind: 'update', status: 'running' },
    });
  });

  it('asks for names once for all rows', async () => {
    const { access, swarms, views } = setup();

    await views.toDtos([row(), row({ id: 'other' })]);

    expect(access.serverNames).toHaveBeenCalledTimes(1);
    expect(access.serverNames).toHaveBeenCalledWith(['item']);
    expect(swarms.listByIds).not.toHaveBeenCalled();
  });
});
