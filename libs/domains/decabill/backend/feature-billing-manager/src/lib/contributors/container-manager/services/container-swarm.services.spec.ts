import { runWithTenantId } from '@forepath/shared/backend';

import {
  clearHostPortClaims,
  registerHostPortClaims,
} from '../../network-manager/utils/network-manager-port-claims.utils';
import {
  actor,
  COMPOSE,
  type DockerNode,
  type Host,
  NETWORK,
  setup,
  USER,
  World,
} from '../utils/__fixtures__/swarm-world';

import { ComposeUnavailableError } from './container-compose-files.service';

describe('swarm services', () => {
  let world: World;
  let t: ReturnType<typeof setup>;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
  });

  afterEach(() => {
    t.reconciler.onModuleDestroy();
    clearHostPortClaims();
    jest.useRealTimers();
  });

  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  /** Runs passes until nothing is scheduled any more. */
  const settle = async (ms = 30_000) => {
    await jest.advanceTimersByTimeAsync(ms);
  };
  const create = async (nodes: Array<ReturnType<World['assign']>>) =>
    await tenant(() => t.service.create({ name: 'shop', networkId: NETWORK, nodes }, actor));
  const get = async (id: string) => await tenant(() => t.service.get(id, actor));
  const states = async (id: string) => (await get(id)).nodes.map((node) => node.state);

  it('stays planned without touching a server until two of them are ready, then starts on its own', async () => {
    const [a, b] = [world.host('a'), world.host('b', { missing: ['interconnect_missing'], member: false })];
    const swarm = await create([world.assign(a, 'manager'), world.assign(b, 'worker')]);
    const { id: stackId } = await tenant(() =>
      t.workloads.createStack(swarm.id, { name: 'web', composeYaml: COMPOSE }, actor),
    );

    await settle();

    expect(world.log).toEqual([]);
    expect(t.interconnect.ensureMember).not.toHaveBeenCalled();
    expect(await get(swarm.id)).toMatchObject({
      state: 'planned',
      nodes: [
        { state: 'planned', reason: null },
        { state: 'waiting', reason: 'interconnect_missing' },
      ],
      stacks: [{ id: stackId, state: 'pending' }],
    });

    b.missing = [];
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();

    expect(world.log).toEqual(['init', 'networks', 'join', 'deploy']);
    expect(await get(swarm.id)).toMatchObject({
      state: 'active',
      addressPool: '10.210.0.0/16',
      mtu: 1370,
      nodes: [
        { state: 'ready', role: 'manager' },
        { state: 'ready', role: 'worker' },
      ],
      stacks: [{ state: 'deployed' }],
    });
    expect(world.deployed[0]).toContain('com.docker.network.driver.mtu: "1420"');
    expect(world.uses.get(swarm.id)?.memberIds).toHaveLength(2);
    expect(world.notices).toEqual(['swarm_started']);
    expect(JSON.stringify([world.changeRows, world.published, [...world.swarmRows.values()]])).not.toContain('SWMTKN');
  });

  it('waits until the servers run the traffic policy, however long that takes', async () => {
    const [a, b, c] = [world.host('a'), world.host('b'), world.host('c')];

    world.withoutPolicy = new Set([a.id, b.id, c.id]);
    const swarm = await create([world.assign(a, 'manager'), world.assign(b, 'worker')]);

    await tenant(() => t.workloads.createStack(swarm.id, { name: 'web', composeYaml: COMPOSE }, actor));
    await settle(90_000);
    expect(world.log).toEqual([]);
    expect(await get(swarm.id)).toMatchObject({
      state: 'starting',
      nodes: [
        { state: 'waiting', reason: 'policy_pending' },
        { state: 'waiting', reason: 'policy_pending' },
      ],
    });

    // One server is not enough to start.
    world.withoutPolicy.delete(a.id);
    await settle(20_000);
    expect(world.log).toEqual([]);

    world.withoutPolicy.delete(b.id);
    await settle(60_000);
    expect(await states(swarm.id)).toEqual(['ready', 'ready']);
    expect((await get(swarm.id)).stacks).toMatchObject([{ state: 'deployed' }]);
    expect(world.log).toContain('deploy');

    // A third server that never gets the policy neither joins nor holds up the applications.
    await tenant(() => t.service.addNodes(swarm.id, [world.assign(c, 'worker')], actor));
    await tenant(() =>
      t.workloads.createStack(swarm.id, { name: 'two', composeYaml: 'services: { a: { image: b } }' }, actor),
    );
    await settle(60_000);
    expect(await get(swarm.id)).toMatchObject({
      nodes: [{ state: 'ready' }, { state: 'ready' }, { state: 'waiting', reason: 'policy_pending' }],
      stacks: [{ state: 'deployed' }, { state: 'deployed' }],
    });
    expect(world.log.filter((entry) => entry === 'join')).toHaveLength(1);

    // Later only the job looks again, once each time.
    await settle(600_000);
    expect(jest.getTimerCount()).toBe(0);

    const looks = jest.spyOn(t.interconnect, 'membersWithPolicy');

    for (let run = 0; run < 3; run += 1) {
      await tenant(() => t.reconciler.reconcileTenant());
      await settle(300_000);
    }

    expect(looks).toHaveBeenCalledTimes(3);
    world.withoutPolicy.clear();
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();
    expect(await states(swarm.id)).toEqual(['ready', 'ready', 'ready']);
  });

  it('checks a few swarms at a time and does not wait for one that hangs', async () => {
    let running = 0;
    let most = 0;
    const order: string[] = [];

    for (let index = 0; index < 10; index += 1) world.swarmRows.set(`s${index}`, { id: `s${index}` } as never);

    jest.spyOn(t.reconciler, 'reconcile').mockImplementation(async (id) => {
      order.push(id);
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, id === 's0' ? 3_600_000 : 1_000));
      running -= 1;
    });
    let done = false;
    const job = tenant(() => t.reconciler.reconcileTenant()).then(() => (done = true));

    await settle(10_000);
    expect(order).toEqual(Array.from({ length: 10 }, (_, index) => `s${index}`));
    expect(most).toBe(8);
    expect(done).toBe(false);

    await settle(60_000);
    expect(done).toBe(true);
    await job;
  });

  it('never touches a foreign swarm and refuses the nftables backend', async () => {
    const a = world.host('a');
    const foreign = world.host('b', { docker: { state: 'active', nodeId: 'somebody', marker: null } });
    const nftables = world.host('c', { docker: { state: 'inactive', nodeId: null, marker: null, nftables: true } });
    const swarm = await create([
      world.assign(a, 'manager'),
      world.assign(foreign, 'worker'),
      world.assign(nftables, 'worker'),
    ]);

    await settle();
    await tenant(() => t.reconciler.reconcileTenant());

    expect(world.log).toEqual([]);
    expect((await get(swarm.id)).nodes.map((node) => node.reason)).toEqual([null, 'foreign_swarm', 'nftables_backend']);
    expect(world.notices).toEqual(['swarm_node_problem', 'swarm_node_problem']);
  });

  async function running(managers: number, workers: number) {
    const hosts = Array.from({ length: managers + workers }, (_, index) => world.host(String(index)));
    const swarm = await create(hosts.map((host, index) => world.assign(host, index < managers ? 'manager' : 'worker')));

    await settle();
    expect(await states(swarm.id)).toEqual(hosts.map(() => 'ready'));
    world.log = [];
    world.notices = [];

    return { id: swarm.id, hosts, nodes: (await get(swarm.id)).nodes };
  }

  it('drains a server before it leaves and replaces the join tokens', async () => {
    const { id, nodes, hosts } = await running(1, 2);

    (world.cluster[2] as DockerNode).tasks = 4;
    await tenant(() => t.service.removeNode(id, nodes[2]?.id as string, {}, actor));
    expect(await states(id)).toEqual(['ready', 'ready', 'leaving']);
    await settle();

    expect(world.log).toEqual(['--availability drain', 'leave', 'rm', 'rotate']);
    expect(await states(id)).toEqual(['ready', 'ready']);
    expect(hosts[2]?.docker.state).toBe('inactive');
    expect(world.uses.get(id)?.memberIds).toEqual([hosts[0]?.id, hosts[1]?.id]);
  });

  it('keeps the last manager and the last server', async () => {
    const { id, nodes } = await running(1, 1);
    const [manager, worker] = nodes.map((node) => node.id) as [string, string];

    await expect(tenant(() => t.service.removeNode(id, manager, { force: true }, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_LAST_MANAGER' },
    });
    await expect(tenant(() => t.service.updateNode(id, manager, { role: 'worker' }, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_LAST_MANAGER' },
    });

    await tenant(() => t.service.removeNode(id, worker, {}, actor));
    await settle();
    await expect(tenant(() => t.service.removeNode(id, manager, {}, actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_IN_USE' },
    });
  });

  it('applies roles, promotions first, and leaves `pause` alone', async () => {
    const { id, nodes } = await running(1, 1);
    const [first, second] = nodes.map((node) => node.id) as [string, string];

    (world.cluster[1] as DockerNode).availability = 'pause';
    await tenant(() => t.service.updateNode(id, second, { role: 'manager' }, actor));
    await settle();
    await tenant(() => t.service.updateNode(id, first, { role: 'worker', availability: 'drain' }, actor));
    await settle();

    expect(world.log).toEqual(['--role manager', '--availability drain', '--role worker']);
    expect((await get(id)).nodes.map((node) => node.actualRole)).toEqual(['worker', 'manager']);
  });

  it('reports a dead server, which can be removed by force', async () => {
    const { id, nodes, hosts } = await running(1, 2);

    (hosts[2] as Host).up = false;
    await tenant(() => t.reconciler.reconcileTenant());
    await tenant(() => t.reconciler.reconcileTenant());

    expect((await get(id)).state).toBe('degraded');
    expect(world.notices).toEqual(['swarm_node_problem']);

    await tenant(() => t.service.removeNode(id, nodes[2]?.id as string, { force: true }, actor));
    await settle();
    expect(await states(id)).toEqual(['ready', 'ready']);
    expect(world.cluster).toHaveLength(2);

    // It comes back later, still in the swarm it was taken out of: cleaned up when it is used again.
    (hosts[2] as Host).up = true;
    await tenant(() => t.service.addNodes(id, [world.assign(hosts[2] as Host, 'worker')], actor));
    await settle();
    expect(await states(id)).toEqual(['ready', 'ready', 'ready']);
    expect((await get(id)).state).toBe('active');
  });

  it('starts services Swarm forgot while their server was away', async () => {
    await running(1, 1);
    world.forgotten = ['svc1'];
    await tenant(() => t.reconciler.reconcileTenant());
    await tenant(() => t.reconciler.reconcileTenant());

    expect(world.log.filter((entry) => entry.startsWith('start '))).toEqual(['start svc1']);
  });

  it('says once that the managers lost their majority', async () => {
    const { id, hosts } = await running(3, 0);

    (hosts[0] as Host).up = false;
    (hosts[1] as Host).up = false;
    await tenant(() => t.reconciler.reconcileTenant());
    await tenant(() => t.reconciler.reconcileTenant());

    expect((await get(id)).state).toBe('unreachable');
    expect(world.notices).toEqual(['swarm_unreachable']);
    await expect(tenant(() => t.workloads.listServices(id, actor))).rejects.toMatchObject({ status: 409 });
  });

  it('hands over to a worker when the service of the only manager ends', async () => {
    const { id, hosts } = await running(1, 1);
    const done = tenant(() => t.reconciler.leaveForTeardown(hosts[0]?.id as string));

    await settle();
    await done;

    expect(world.log).toEqual(expect.arrayContaining(['--role manager', '--availability drain', 'leave', 'rm']));
    expect(await get(id)).toMatchObject({ state: 'active', nodes: [{ role: 'manager', state: 'ready' }] });

    // The last server goes too: the definition stays.
    const last = tenant(() => t.reconciler.leaveForTeardown(hosts[1]?.id as string));

    await settle();
    await last;
    expect(await get(id)).toMatchObject({ state: 'planned', nodes: [], addressPool: null });
  });

  it('dissolves: workers first, and only by force without a dead server', async () => {
    const { id, hosts } = await running(1, 1);

    (hosts[1] as Host).up = false;
    await tenant(() => t.service.dissolve(id, {}, actor));
    await settle();
    expect((await get(id)).nodes).toMatchObject([{ reason: 'leave_failed' }]);
    await expect(tenant(() => t.service.update(id, { name: 'other' }, actor))).rejects.toMatchObject({ status: 409 });

    await tenant(() => t.service.dissolve(id, { force: true }, actor));
    await settle();
    await expect(get(id)).rejects.toMatchObject({ status: 404 });
    expect(world.uses.size).toBe(0);
  });

  it('keeps swarms, servers and networks of other customers apart', async () => {
    const a = world.host('a');
    const swarm = await create([world.assign(a, 'manager')]);
    const stranger = { userId: 'user-2', actorUserId: 'user-2' };

    await expect(tenant(() => t.service.get(swarm.id, stranger))).rejects.toMatchObject({ status: 404 });
    await expect(tenant(() => t.service.dissolve(swarm.id, { force: true }, stranger))).rejects.toMatchObject({
      status: 404,
    });
    await expect(tenant(() => t.service.forService(a.subscriptionId, a.id, stranger))).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      tenant(() => t.service.create({ name: 'x', networkId: NETWORK, nodes: [] }, stranger)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(tenant(() => t.service.addNodes(swarm.id, [world.assign(a, 'worker')], actor))).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_SERVICE_TAKEN' },
    });
    await expect(tenant(() => t.service.get(swarm.id, { asAdmin: true }))).resolves.toMatchObject({ userId: USER });
  });

  it('shows the pages once both add-ons are available or a swarm exists', async () => {
    expect(await tenant(() => t.service.isVisible(USER))).toBe(false);
    t.offering.findAvailableModuleKeys.mockImplementation(async (_user, keys) => keys);
    expect(await tenant(() => t.service.isVisible(USER))).toBe(true);
  });

  it('claims the ports of the swarm on its servers and refuses taken ones', async () => {
    const { id, hosts } = await running(1, 1);
    const hostId = hosts[1]?.id as string;

    expect(await tenant(() => t.service.portClaims(hostId))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 2377 }),
        expect.objectContaining({ from: 4789, protocol: 'udp' }),
      ]),
    );
    expect(await tenant(() => t.service.swarmOfService({ itemId: hostId }))).toMatchObject({ name: 'shop' });

    registerHostPortClaims('application-store', async (itemId) =>
      itemId === hostId ? [{ protocol: 'tcp', from: 8080, to: 8080, label: 'Nextcloud' }] : [],
    );
    await expect(
      tenant(() => t.workloads.createStack(id, { name: 'web', composeYaml: COMPOSE }, actor)),
    ).rejects.toMatchObject({
      response: { code: 'CONTAINER_SWARM_PORT_IN_USE', message: 'Port 8080/tcp is used by Nextcloud' },
    });
  });

  it('limits the published ports of a stack and of a swarm', async () => {
    const swarm = await create([]);
    const stack = (name: string, ports: string) =>
      tenant(() =>
        t.workloads.createStack(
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
      t.workloads.updateStack(
        swarm.id,
        first.id,
        { composeYaml: 'services: { a: { image: b, ports: ["12000-12399:1-400"] } }' },
        actor,
      ),
    );
    await expect(
      tenant(() =>
        t.workloads.updateStack(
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
    const stack = await tenant(() => t.workloads.createStack(id, { name: 'web', composeYaml: COMPOSE }, actor));

    await settle();
    world.stackError = 'services.web.foo is not allowed';
    const limited = await tenant(() =>
      t.workloads.updateStackLimits(id, stack.id, { web: { cpus: 0.5, memoryBytes: 268435456 } }, actor),
    );

    expect(limited.composeYaml).toContain('# keep');
    expect(limited.limits).toEqual([expect.objectContaining({ service: 'web', cpus: 0.5, memoryBytes: 268435456 })]);
    await settle();
    expect((await get(id)).stacks).toMatchObject([{ state: 'failed', error: 'services.web.foo is not allowed' }]);
    expect(world.notices).toEqual(['swarm_stack_failed']);

    await tenant(() => t.workloads.removeStack(id, stack.id, actor));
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

    await expect(tenant(() => t.workloads.createStack(swarm.id, input, actor))).rejects.toMatchObject({ status: 400 });
  });

  it('answers with small hints whatever a file repeats, and with a code when it is too complex', async () => {
    const swarm = await create([]);
    const refs = Array.from({ length: 99 }, (_, i) => `  s${i}: { image: x, volumes: *v }`).join('\n');
    const save = (composeYaml: string) =>
      tenant(() => t.workloads.createStack(swarm.id, { name: 'big', composeYaml }, actor));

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

  it('tries a stack again when no worker was free, instead of failing it', async () => {
    const { id } = await running(1, 1);

    jest.spyOn(t.files, 'run').mockRejectedValueOnce(new ComposeUnavailableError());
    world.stackRows.set('s1', {
      id: 's1',
      swarmId: id,
      name: 'web',
      composeYaml: COMPOSE,
      publishedPorts: [],
      state: 'pending',
      updatedAt: new Date(),
    } as never);
    await tenant(() => t.reconciler.reconcile(id));
    expect((await get(id)).stacks).toMatchObject([{ state: 'pending' }]);
    await tenant(() => t.reconciler.reconcileTenant());
    await settle();
    expect((await get(id)).stacks).toMatchObject([{ state: 'deployed' }]);
  });
});
