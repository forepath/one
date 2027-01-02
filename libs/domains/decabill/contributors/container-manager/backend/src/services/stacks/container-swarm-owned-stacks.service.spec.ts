import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { parse } from 'yaml';

import { actor, COMPOSE, NETWORK } from '../../testing/swarm-fixtures.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';
import { ownedStackHash } from '../../utils/swarms/owned-stack-hash.utils';
import type { ContainerSwarmsApiService } from '../api/container-swarms-api.service';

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

describe('ContainerSwarmOwnedStacksService', () => {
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

  it('deploys the file of an add-on with configs and hardening carried over, and local data pinned', async () => {
    const swarmId = await start();
    const { revision } = await deploy(swarmId);

    await settle();

    const file = parse(world.deployed.at(-1) as string);

    expect(file.configs.conf).toEqual({ name: expect.stringMatching(/^as-shop_conf_[0-9a-f]{16}$/), file: './c0' });
    expect(file.services.web.security_opt).toBeUndefined();
    expect(file.services.db.deploy.placement.constraints).toHaveLength(1);
    expect(JSON.stringify(file)).not.toContain('s3cret');
    expect(await tenant(() => api.findOwnedStack(swarmId, owner, 'as-shop'))).toMatchObject({
      state: 'deployed',
      revision,
      openVolumes: 0,
      uncheckedServers: [],
      contentHash: ownedStackHash(OWNED, "SECRET='s3cret'\n"),
    });
  });

  it('shows the stack to the customer, who can neither change nor remove it', async () => {
    const swarmId = await start();
    const { id } = await deploy(swarmId);
    const refused = { response: { code: 'CONTAINER_MANAGER_OWNED_BY_MODULE', message: 'Managed by Applications' } };
    const file = { composeYaml: COMPOSE };

    await settle();
    expect((await tenant(() => t.queries.get(swarmId, actor))).stacks).toMatchObject([
      { name: 'as-shop', owner: { module: 'application-store', label: 'Applications' } },
    ]);

    for (const work of [
      () => t.stackActions.updateStack(swarmId, id, file, actor),
      () => t.stackActions.updateStackLimits(swarmId, id, { web: { cpus: 1, memoryBytes: null, pids: null } }, actor),
      () => t.stackActions.redeployStack(swarmId, id, actor),
      () => t.stackActions.removeStack(swarmId, id, { asAdmin: true }),
    ]) {
      await expect(tenant(work as () => Promise<unknown>)).rejects.toMatchObject(refused);
    }

    world.serviceSpec = { Name: 'as-shop_web', Labels: { 'com.docker.stack.namespace': 'as-shop' }, TaskTemplate: {} };
    await expect(tenant(() => t.stackServices.scaleService(swarmId, 'a'.repeat(25), 2, actor))).rejects.toMatchObject(
      refused,
    );
    await expect(tenant(() => t.stackServices.restartService(swarmId, 'a'.repeat(25), actor))).rejects.toMatchObject(
      refused,
    );
  });

  it('never touches a stack of somebody else, and refuses its labels in files of customers', async () => {
    const swarmId = await start();

    await tenant(() => t.stackActions.createStack(swarmId, { name: 'as-shop', composeYaml: COMPOSE }, actor));
    await expect(deploy(swarmId)).rejects.toThrow('already exists');
    await expect(
      tenant(() => t.stackActions.createStack(swarmId, { name: 'x', composeYaml: OWNED }, actor)),
    ).rejects.toThrow('reserved');
    expect(await tenant(() => api.findOwnedStack(swarmId, owner, 'as-shop'))).toBeNull();
    expect(await tenant(() => api.listOwnedVolumes(swarmId, owner, 'as-shop', actor))).toEqual([]);
    await tenant(() => api.removeOwned(swarmId, owner, 'as-shop', actor));
    expect(await tenant(() => t.rows.stacks.listBySwarmId(swarmId))).toHaveLength(1);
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
    const find = () => tenant(() => t.rows.stacks.listBySwarmId(swarmId));
    const removals = () => world.scripts.filter((script) => /docker stack ls[^]*docker stack rm/.test(script));

    world.foreignStacks = ['as-shop', 'mine'];
    await deploy(swarmId);
    await tenant(() => t.stackActions.createStack(swarmId, { name: 'mine', composeYaml: COMPOSE }, actor));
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
      t.stackActions.removeStack(
        swarmId,
        (await t.rows.stacks.listBySwarmId(swarmId)).find(({ name }) => name === 'mine')?.id as string,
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
    expect(await tenant(() => api.findOwnedStack(swarmId, owner, 'as-shop'))).toMatchObject({
      state: 'removing',
      error: 'services that do not belong to it',
    });

    world.partlyForeign = false;
    await tenant(() => t.reconcileJob.run());
    await settle();
    expect(await tenant(() => api.findOwnedStack(swarmId, owner, 'as-shop'))).toBeNull();
  });
});
