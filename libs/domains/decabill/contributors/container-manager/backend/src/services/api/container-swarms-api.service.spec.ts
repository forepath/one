import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

import type { ContainerSwarmsApiService } from './container-swarms-api.service';

const owner = { module: 'application-store', ref: 'inst-1' };
const OWNED = `services:
  web:
    image: app
    labels: { io.decabill.owner: application-store }
    security_opt: ["no-new-privileges:true"]
    configs: [{ source: conf, target: /etc/conf }]
  db: { image: db, volumes: ["data:/data"] }
configs: { conf: { content: "key: \${SECRET}" } }
volumes: { data: {} }
`;

describe('ContainerSwarmsApiService', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let api: ContainerSwarmsApiService;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    api = t.swarmsApi;
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async () => await jest.advanceTimersByTimeAsync(30_000);
  const start = async () => {
    const swarm = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: [world.assign(world.host('a'), 'manager'), world.assign(world.host('b'), 'worker')],
        },
        actor,
      ),
    );

    await settle();

    return swarm.id;
  };
  const deploy = (swarmId: string, composeYaml = OWNED) =>
    tenant(() => api.deployOwned(swarmId, owner, { name: 'as-shop', composeYaml, env: "SECRET='s3cret'\n" }, actor));

  it('compares files without their text', () => {
    expect(api.hashFiles('services: {}', null)).toBe(api.hashFiles('services: {}', ''));
    expect(api.hashFiles('services: {}', 'A=1')).not.toBe(api.hashFiles('services: {}', 'A=2'));
  });

  it('removes networks of add-ons, and says when something still uses one', async () => {
    const swarmId = await start();
    const onManager = jest.spyOn(t.managers, 'onManager');
    const remove = (network = 'decabill-swarm-web-1') => tenant(() => api.removeNetwork(swarmId, network));

    onManager.mockResolvedValue({ code: 0, stdout: '', stderr: '' });
    expect(await remove()).toBe(true);
    onManager.mockResolvedValue({ code: 47, stdout: '', stderr: '' });
    expect(await remove()).toBe(false);
    onManager.mockResolvedValue({ code: 1, stdout: '', stderr: '' });
    await expect(remove()).rejects.toMatchObject({ status: 409 });
    onManager.mockResolvedValue(null);
    await expect(remove()).rejects.toMatchObject({ status: 409 });
    await expect(remove('swarm-shared')).rejects.toThrow('Not a network of an add-on');
  });

  it('removes the stack, keeps its data and deletes it when that is asked for', async () => {
    const swarmId = await start();

    await deploy(swarmId);
    await settle();

    const volumeIds = await tenant(() => api.listOwnedVolumes(swarmId, owner, 'as-shop', actor));

    expect(volumeIds).toHaveLength(1);
    expect(await tenant(() => api.listOwnedStacks([swarmId], owner.module))).toEqual(
      new Map([[owner.ref, expect.objectContaining({ state: 'deployed', openVolumes: 0 })]]),
    );
    await tenant(() => api.restartOwned(swarmId, owner, 'as-shop', actor));
    expect(world.scripts.at(-1)).toContain('docker service update --detach --force');
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    await settle();
    expect(await tenant(() => api.findOwnedStack(swarmId, owner, 'as-shop'))).toBeNull();
    expect(world.volumeRows.size).toBe(1);

    await tenant(() => api.deleteReleasedVolume(swarmId, volumeIds[0] as string, actor));
    expect(world.volumeRows.size).toBe(0);
    await tenant(() => api.deleteReleasedVolume(swarmId, volumeIds[0] as string, actor));
  });

  it('checks the customer', async () => {
    const swarmId = await start();

    await expect(tenant(() => api.getSwarm(swarmId, { userId: 'somebody' }))).rejects.toThrow('Swarm not found');
    expect(await tenant(() => api.getSwarm(swarmId, actor))).toMatchObject({
      started: true,
      nodes: [{ joined: true }, { joined: true }],
    });
  });
});
