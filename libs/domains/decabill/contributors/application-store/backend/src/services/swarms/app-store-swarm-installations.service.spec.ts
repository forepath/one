import { refused, type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, SWARM } from '../../testing/store-servers.testing';

describe('AppStoreSwarmInstallationsService', () => {
  let { world, t, install, run, row, lastOperation } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, t, install, run, row, lastOperation } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

  const id = () => row()?.id as string;

  it('shows the stack of an application without installing it', async () => {
    const dto = { repositoryId: row()?.repositoryId ?? '00000000-0000-4000-8000-00000000000b', app: 'shop' };
    const preview = await tenant(() =>
      t.service.preview(SWARM, { ...dto, version: '1.0.0', name: 'mine' } as never, customer),
    );

    expect(preview).toMatchObject({
      name: 'mine',
      project: 'as-mine',
      origin: 'application-store:shop@1.0.0',
      warnings: [],
    });
    expect(preview.composeYaml).toContain('acme/shop:1');
    expect(world.installationRows.size).toBe(0);
    expect(world.swarms.stacks.size).toBe(0);
  });

  it('changes settings and keeps generated secrets', async () => {
    await install();
    await run();

    const secret = row()?.values?.['SECRET'];

    await tenant(() => t.service.change(SWARM, id(), { values: { GREETING: 'new' } } as never, customer));

    expect(lastOperation()).toMatchObject({ kind: 'reconfigure', status: 'queued' });
    expect(row()?.values).toMatchObject({ SECRET: secret, GREETING: 'new' });
  });

  it('updates only to a newer version', async () => {
    await install();
    await expect(
      tenant(() => t.service.update(SWARM, id(), { version: '1.1.0' } as never, customer)),
    ).rejects.toMatchObject(refused('APP_STORE_INSTALLATION_BUSY'));
    await run();
    await expect(
      tenant(() => t.service.update(SWARM, id(), { version: '1.0.0' } as never, customer)),
    ).rejects.toMatchObject(refused('APP_STORE_UPDATE_NOT_ALLOWED'));
    await tenant(() => t.service.update(SWARM, id(), { version: '1.1.0' } as never, customer));

    expect(lastOperation()).toMatchObject({ kind: 'update', params: { targetVersion: '1.1.0' } });
  });

  it('removes data only with the name of the application', async () => {
    await install();
    await run();

    await expect(
      tenant(() => t.service.remove(SWARM, id(), { deleteData: true, confirm: 'other' } as never, customer)),
    ).rejects.toMatchObject(refused('APP_STORE_CONFIRM_NAME'));
    await tenant(() => t.service.remove(SWARM, id(), { deleteData: true, confirm: 'one' } as never, customer));

    expect(lastOperation()).toMatchObject({ kind: 'uninstall', params: { deleteData: true } });
  });
});
