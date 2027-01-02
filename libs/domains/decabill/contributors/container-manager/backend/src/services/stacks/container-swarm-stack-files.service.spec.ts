import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmStackFilesService: local data of a swarm', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.stackActions.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
  const code = (value: string) => ({ response: { code: `CONTAINER_SWARM_${value}` } });

  /** A manager and two workers; the first worker gets the data. */
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    hosts = ['a', 'b', 'c'].map((name) => world.host(name));
    const swarm = await tenant(() =>
      t.lifecycle.create(
        {
          name: 'shop',
          networkId: NETWORK,
          nodes: hosts.map((host, index) => world.assign(host, index === 0 ? 'manager' : 'worker')),
        },
        actor,
      ),
    );

    id = swarm.id;
    await settle();
    world.log = [];
    world.notices = [];
    world.resolved = [];
  });

  afterEach(() => {
    t.stop();
    jest.useRealTimers();
  });

  it.each([
    ['replicas', 'deploy: { replicas: 3 }', 'VOLUME_REPLICAS'],
    ['a rule no server fits', 'deploy: { placement: { constraints: ["node.role == nobody"] } }', 'VOLUME_PLACEMENT'],
  ])('refuses %s', async (_name, deploy, expected) => {
    await expect(
      save(`services: { db: { image: x, volumes: ["data:/d"], ${deploy} } }\nvolumes: { data: {} }`),
    ).rejects.toMatchObject(code(expected));
    expect(world.volumeRows.size).toBe(0);
  });
});

describe('ContainerSwarmStackFilesService: stacks of add-ons in swarms', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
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

  it('refuses stacks of customers in the networks of add-ons, however they are written', async () => {
    const swarmId = await start();
    const create = (networks: string, env = '') =>
      tenant(() =>
        t.stackActions.createStack(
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
});
