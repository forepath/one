import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { actor, COMPOSE, NETWORK } from '../../testing/swarm-fixtures.testing';
import type { Host } from '../../testing/swarm-hosts.testing';
import { setup } from '../../testing/swarm-services.testing';
import { World } from '../../testing/swarm-world.testing';

describe('ContainerSwarmStacksService: swarm services', () => {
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
  /** Runs passes until nothing is scheduled any more. */
  const settle = async (ms = 30_000) => {
    await jest.advanceTimersByTimeAsync(ms);
  };
  const create = async (nodes: Array<ReturnType<World['assign']>>) =>
    await tenant(() => t.lifecycle.create({ name: 'shop', networkId: NETWORK, nodes }, actor));
  const get = async (id: string) => await tenant(() => t.queries.get(id, actor));
  const states = async (id: string) => (await get(id)).nodes.map((node) => node.state);

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const swarm = await create(hosts.map((host, index) => world.assign(host, index < managers ? 'manager' : 'worker')));

    await settle();
    expect(await states(swarm.id)).toEqual(hosts.map(() => 'ready'));
    world.log = [];
    world.notices = [];

    return { id: swarm.id, hosts, nodes: (await get(swarm.id)).nodes };
  }

  it('limits the published ports of a stack and of a swarm', async () => {
    const swarm = await create([]);
    const stack = (name: string, ports: string) =>
      tenant(() =>
        t.stackActions.createStack(
          swarm.id,
          { name, composeYaml: `services: { a: { image: b, ports: ["${ports}:${ports}"] } }` },
          actor,
        ),
      );
    const refused = { status: 400, response: { code: 'CONTAINER_SWARM_TOO_MANY_PORTS' } };

    await expect(stack('huge', '1000-60000')).rejects.toMatchObject(refused);
    const first = await stack('one', '10000-10399');

    await expect(stack('two', '11000-11100')).rejects.toMatchObject(refused);
    await stack('two', '11000-11099');
    // The stack itself does not count twice when it is saved again.
    await tenant(() =>
      t.stackActions.updateStack(
        swarm.id,
        first.id,
        { composeYaml: 'services: { a: { image: b, ports: ["12000-12399:1-400"] } }' },
        actor,
      ),
    );
    await expect(
      tenant(() =>
        t.stackActions.updateStack(
          swarm.id,
          first.id,
          { composeYaml: 'services: { a: { image: b, ports: ["11050:80"] } }' },
          actor,
        ),
      ),
    ).rejects.toMatchObject({ response: { code: 'CONTAINER_SWARM_PORT_IN_USE' } });
  });

  it('deploys, limits and removes stacks and reports failures', async () => {
    const { id } = await running(1, 1);
    const stack = await tenant(() => t.stackActions.createStack(id, { name: 'web', composeYaml: COMPOSE }, actor));

    await settle();
    world.stackError = 'services.web.foo is not allowed';
    const limited = await tenant(() =>
      t.stackActions.updateStackLimits(id, stack.id, { web: { cpus: 0.5, memoryBytes: 268435456 } }, actor),
    );

    expect(limited.composeYaml).toContain('# keep');
    expect(limited.limits).toEqual([expect.objectContaining({ service: 'web', cpus: 0.5, memoryBytes: 268435456 })]);
    await settle();
    expect((await get(id)).stacks).toMatchObject([{ state: 'failed', error: 'services.web.foo is not allowed' }]);
    expect(world.notices).toEqual(['swarm_stack_failed']);

    await tenant(() => t.stackActions.removeStack(id, stack.id, actor));
    await settle();
    expect((await get(id)).stacks).toEqual([]);
    expect(world.log).toContain('stack rm');
  });

  it.each([
    [{ name: 'web', composeYaml: 'services: [' }],
    [{ name: 'web', composeYaml: 'volumes: {}' }],
    [{ name: 'web', composeYaml: COMPOSE, env: 'PATH=/tmp' }],
    [{ name: 'web', composeYaml: 'services:\n  a:\n    labels: { io.decabill.owner: x }' }],
  ])('refuses unusable stack files %#', async (input) => {
    const swarm = await create([]);

    await expect(tenant(() => t.stackActions.createStack(swarm.id, input, actor))).rejects.toMatchObject({
      status: 400,
    });
  });

  it('answers with small hints whatever a file repeats, and with a code when it is too complex', async () => {
    const swarm = await create([]);
    const refs = Array.from({ length: 99 }, (_, i) => `  s${i}: { image: x, volumes: *v }`).join('\n');
    const save = (composeYaml: string) =>
      tenant(() => t.stackActions.createStack(swarm.id, { name: 'big', composeYaml }, actor));

    await expect(save(`x: &v [${'a:b,'.repeat(30_000)}]\nservices:\n${refs}\n`)).rejects.toMatchObject({
      status: 400,
      response: { code: 'CONTAINER_COMPOSE_TOO_COMPLEX' },
    });

    // Ten references of a service each: 990 volumes, every one shorter than its hint.
    const mounts = Array.from({ length: 10 }, (_, i) => `v${i}:/d${i}`).join(', ');
    const stack = await save(
      `x: &v [${mounts}]\nservices:\n${refs}\nvolumes: { ${Array.from({ length: 10 }, (_, i) => `v${i}: { driver: x }`).join(', ')} }`,
    );

    expect(stack.hints).toHaveLength(200);
    await expect(
      save(`x: &v [${Array.from({ length: 11 }, (_, i) => `v${i}:/d${i}`).join(', ')}]\nservices:\n${refs}\n`),
    ).rejects.toMatchObject({ response: { code: 'CONTAINER_COMPOSE_TOO_COMPLEX' } });
  });
});

describe('ContainerSwarmStacksService: local data of a swarm', () => {
  const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);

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

  it('shows a stack before it is saved and saves nothing', async () => {
    const { volumes: preview } = await tenant(() =>
      t.stackActions.previewStack(id, { name: 'shop', composeYaml: DB }, actor),
    );

    expect(preview).toMatchObject([
      {
        key: 'data',
        isNew: true,
        fixed: false,
        question: null,
        itemId: hosts[1]?.id,
        servers: hosts.map((host) => host.id),
      },
    ]);
    expect(world.volumeRows.size).toBe(0);
  });
});
