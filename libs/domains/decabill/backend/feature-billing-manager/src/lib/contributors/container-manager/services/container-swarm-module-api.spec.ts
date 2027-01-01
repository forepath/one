import { runWithTenantId } from '@forepath/shared/backend';
import { parse } from 'yaml';

import { actor, COMPOSE, NETWORK, setup, World } from '../utils/__fixtures__/swarm-world';

import { ContainerSwarmModuleApi, ownedStackHash } from './container-swarm-module-api.service';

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

describe('stacks of add-ons in swarms', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let api: ContainerSwarmModuleApi;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    api = new ContainerSwarmModuleApi(
      t.swarms as never,
      t.nodes as never,
      t.stacks as never,
      t.servers as never,
      t.service,
      t.workloads,
      t.storage,
      t.reconciler,
    );
  });

  afterEach(() => {
    t.reconciler.onModuleDestroy();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async () => await jest.advanceTimersByTimeAsync(30_000);
  const start = async () => {
    const swarm = await tenant(() =>
      t.service.create(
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

  it('deploys the file of an add-on with configs and hardening carried over, and local data pinned', async () => {
    const swarmId = await start();
    const { revision } = await deploy(swarmId);

    await settle();

    const file = parse(world.deployed.at(-1) as string);

    expect(file.configs.conf).toEqual({ name: expect.stringMatching(/^as-shop_conf_[0-9a-f]{16}$/), file: './c0' });
    expect(file.services.web.security_opt).toBeUndefined();
    expect(file.services.db.deploy.placement.constraints).toHaveLength(1);
    expect(JSON.stringify(file)).not.toContain('s3cret');
    expect(await tenant(() => api.ownedStack(swarmId, owner, 'as-shop'))).toMatchObject({
      state: 'deployed',
      revision,
      openVolumes: 0,
      uncheckedServers: [],
      contentHash: ownedStackHash(OWNED, "SECRET='s3cret'\n"),
    });
  });

  it('refuses stacks of customers in the networks of add-ons, however they are written', async () => {
    const swarmId = await start();
    const create = (networks: string, env = '') =>
      tenant(() =>
        t.workloads.createStack(
          swarmId,
          { name: 'x', composeYaml: `services: { a: { image: b } }\nnetworks: ${networks}\n`, env },
          actor,
        ),
      );

    for (const [networks, env] of [
      ['{ decabill-swarm-web-1: { external: true } }'],
      ['{ a: { external: true, name: decabill-swarm-web-1 } }'],
      ['{ a: { external: { name: decabill-swarm-web-1 } } }'],
      ['{ a: { external: true, name: "decabill-${X}-web-1" } }', 'X=swarm\n'],
      ['{ a: { <<: { name: "${X:-decabill-swarm-web-1}" }, external: true } }'],
    ]) {
      await expect(create(networks as string, env)).rejects.toThrow('reserved');
    }

    await create('{ a: { external: true, name: swarm-shared } }');
  });

  it('removes networks of add-ons, and says when something still uses one', async () => {
    const swarmId = await start();
    const onManager = jest.spyOn(t.reconciler, 'onManager');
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

  it('shows the stack to the customer, who can neither change nor remove it', async () => {
    const swarmId = await start();
    const { id } = await deploy(swarmId);
    const refused = { response: { code: 'CONTAINER_MANAGER_OWNED_BY_MODULE', message: 'Managed by Applications' } };
    const file = { composeYaml: COMPOSE };

    await settle();
    expect((await tenant(() => t.service.get(swarmId, actor))).stacks).toMatchObject([
      { name: 'as-shop', owner: { module: 'application-store', label: 'Applications' } },
    ]);

    for (const work of [
      () => t.workloads.updateStack(swarmId, id, file, actor),
      () => t.workloads.updateStackLimits(swarmId, id, { web: { cpus: 1, memoryBytes: null, pids: null } }, actor),
      () => t.workloads.redeployStack(swarmId, id, actor),
      () => t.workloads.removeStack(swarmId, id, { asAdmin: true }),
    ]) {
      await expect(tenant(work as () => Promise<unknown>)).rejects.toMatchObject(refused);
    }

    world.serviceSpec = { Name: 'as-shop_web', Labels: { 'com.docker.stack.namespace': 'as-shop' }, TaskTemplate: {} };
    await expect(tenant(() => t.workloads.scaleService(swarmId, 'a'.repeat(25), 2, actor))).rejects.toMatchObject(
      refused,
    );
    await expect(tenant(() => t.workloads.restartService(swarmId, 'a'.repeat(25), actor))).rejects.toMatchObject(
      refused,
    );
  });

  it('never touches a stack of somebody else, and refuses its labels in files of customers', async () => {
    const swarmId = await start();

    await tenant(() => t.workloads.createStack(swarmId, { name: 'as-shop', composeYaml: COMPOSE }, actor));
    await expect(deploy(swarmId)).rejects.toThrow('already exists');
    await expect(
      tenant(() => t.workloads.createStack(swarmId, { name: 'x', composeYaml: OWNED }, actor)),
    ).rejects.toThrow('reserved');
    expect(await tenant(() => api.ownedStack(swarmId, owner, 'as-shop'))).toBeNull();
    expect(await tenant(() => api.ownedVolumes(swarmId, owner, 'as-shop', actor))).toEqual([]);
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    expect(await tenant(() => t.stacks.findBySwarmId(swarmId))).toHaveLength(1);
    await expect(
      tenant(() => api.previewOwned(swarmId, owner, { name: 'as-shop', composeYaml: OWNED }, actor)),
    ).rejects.toThrow('already exists');
    await expect(
      tenant(() =>
        api.deployOwned(swarmId, { module: 'container-manager', ref: 'x' }, { name: 'a', composeYaml: OWNED }, actor),
      ),
    ).rejects.toThrow('Invalid stack owner');
  });

  it('neither takes over nor removes a stack of the same name that was deployed by hand', async () => {
    const swarmId = await start();
    const find = () => tenant(() => t.stacks.findBySwarmId(swarmId));
    const removals = () => world.scripts.filter((script) => /docker stack ls[^]*docker stack rm/.test(script));

    world.foreignStacks = ['as-shop', 'mine'];
    await deploy(swarmId);
    await tenant(() => t.workloads.createStack(swarmId, { name: 'mine', composeYaml: COMPOSE }, actor));
    await settle();

    for (const stack of await find()) {
      expect(stack).toMatchObject({
        state: 'failed',
        claimed: false,
        error: expect.stringContaining('that Decabill did not deploy'),
      });
    }

    expect(world.deployed).toEqual([]);
    await expect(tenant(() => api.restartOwned(swarmId, owner, 'as-shop', actor))).rejects.toThrow('not found');

    // Only forgotten.
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    await tenant(async () =>
      t.workloads.removeStack(
        swarmId,
        (await t.stacks.findBySwarmId(swarmId)).find(({ name }) => name === 'mine')?.id as string,
        actor,
      ),
    );
    await settle();
    expect(await find()).toEqual([]);
    expect(removals()).toEqual([]);

    // The name is free: it is deployed, and its removal looks at the owner first.
    world.foreignStacks = [];
    await deploy(swarmId);
    await settle();
    expect(await find()).toMatchObject([{ state: 'deployed', claimed: true }]);
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    await settle();
    expect(removals()).toHaveLength(1);
    expect(removals()[0].indexOf(`'application-store/inst-1'`)).toBeGreaterThan(-1);
    expect(removals()[0].indexOf(`'application-store/inst-1'`)).toBeLessThan(removals()[0].indexOf('docker stack rm'));
  });

  it('remembers a stack as long as services of somebody else keep it from being removed', async () => {
    const swarmId = await start();

    await deploy(swarmId);
    await settle();
    world.partlyForeign = true;
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    await settle();
    expect(await tenant(() => api.ownedStack(swarmId, owner, 'as-shop'))).toMatchObject({
      state: 'removing',
      error: 'services that do not belong to it',
    });

    world.partlyForeign = false;
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();
    expect(await tenant(() => api.ownedStack(swarmId, owner, 'as-shop'))).toBeNull();
  });

  it('does not deploy stacks of customers any differently', async () => {
    const swarmId = await start();

    await tenant(() =>
      t.workloads.createStack(
        swarmId,
        { name: 'own', composeYaml: 'services: { a: { image: b, security_opt: ["no-new-privileges:true"] } }' },
        actor,
      ),
    );
    await settle();
    expect(world.deployed.at(-1)).toContain('security_opt');
    expect(world.scripts.filter((script) => script.includes(' stack deploy')).join()).not.toContain('python3');
  });

  it('removes the stack, keeps its data and deletes it when that is asked for', async () => {
    const swarmId = await start();

    await deploy(swarmId);
    await settle();

    const volumeIds = await tenant(() => api.ownedVolumes(swarmId, owner, 'as-shop', actor));

    expect(volumeIds).toHaveLength(1);
    expect(await tenant(() => api.ownedStacks([swarmId], owner.module))).toEqual(
      new Map([[owner.ref, expect.objectContaining({ state: 'deployed', openVolumes: 0 })]]),
    );
    await tenant(() => api.restartOwned(swarmId, owner, 'as-shop', actor));
    expect(world.scripts.at(-1)).toContain('docker service update --detach --force');
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    await settle();
    expect(await tenant(() => api.ownedStack(swarmId, owner, 'as-shop'))).toBeNull();
    expect(world.volumeRows.size).toBe(1);

    await tenant(() => api.deleteReleasedVolume(swarmId, volumeIds[0] as string, actor));
    expect(world.volumeRows.size).toBe(0);
    await tenant(() => api.deleteReleasedVolume(swarmId, volumeIds[0] as string, actor));
  });

  it('checks the customer', async () => {
    const swarmId = await start();

    await expect(tenant(() => api.access(swarmId, { userId: 'somebody' }))).rejects.toThrow('Swarm not found');
    expect(await tenant(() => api.access(swarmId, actor))).toMatchObject({
      started: true,
      nodes: [{ joined: true }, { joined: true }],
    });
  });
});
