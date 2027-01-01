import { runWithTenantId } from '@forepath/shared/backend';

import type { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import {
  actor,
  type DockerNode,
  type Host,
  type HostVolume,
  NETWORK,
  setup,
  World,
} from '../utils/__fixtures__/swarm-world';

const DB = 'services: { db: { image: postgres, volumes: ["data:/var/lib/postgresql/data"] } }\nvolumes: { data: {} }';
const EARLIER = 'docker:shop_data 5000 0';

describe('local data of a swarm', () => {
  let world: World;
  let t: ReturnType<typeof setup>;
  let id: string;
  let hosts: Host[];
  const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
  const settle = async (ms = 30_000) => await jest.advanceTimersByTimeAsync(ms);
  const pass = async () => {
    await tenant(() => t.reconciler.reconcile(id));
    await settle();
  };
  const get = async () => await tenant(() => t.service.get(id, actor));
  const volumes = async () => await tenant(() => t.workloads.listVolumes(id, actor));
  const remove = async () => {
    const [stack] = (await get()).stacks;

    await tenant(() => t.workloads.removeStack(id, stack?.id as string, actor));
  };
  const save = async (composeYaml: string, choices?: object[], name = 'shop') =>
    await tenant(() => t.workloads.createStack(id, { name, composeYaml, volumes: choices as never }, actor));
  const update = async (composeYaml: string, choices?: object[]) => {
    const [stack] = (await get()).stacks;

    return await tenant(() =>
      t.workloads.updateStack(id, stack?.id as string, { composeYaml, volumes: choices as never }, actor),
    );
  };
  const decide = async (dto: object, index = 0) => {
    const volume = (await volumes())[index];

    await tenant(() =>
      t.workloads.decideVolume(id, volume?.id as string, { question: volume?.question, ...dto } as never, actor),
    );
    await settle();
  };
  /** Confirms what the answer shows about the restore. */
  const move = async (dto: object, index = 0) => {
    const volume = (await volumes())[index];
    const send = (extra: object = {}) =>
      tenant(() => t.workloads.moveVolume(id, volume?.id as string, { ...dto, ...extra } as never, actor));

    return await send().catch(async ({ response }) => {
      if (response?.code !== 'CONTAINER_SWARM_VOLUME_RESTORED') throw Object.assign(new Error(), { response });

      return await send({ confirm: response.confirm });
    });
  };
  /** Repeats a request with the confirmation of the refusal. */
  const confirmed = async (work: (confirm?: string) => Promise<unknown>) =>
    await tenant(() => work()).catch(async (error) => await tenant(() => work(error.response.confirm)));
  const code = (value: string) => ({ response: { code: `CONTAINER_SWARM_${value}` } });
  const row = () => [...world.volumeRows.values()][0] as ContainerSwarmVolumeEntity;
  const directory = (host: number) => hosts[host]?.volumes.get(row().id) as HostVolume;
  const pinnedTo = () =>
    world.cluster.filter((node) => node.labels.has(row().id)).map((node) => hosts.indexOf(node.host));
  const nodeOf = (host: number) => world.cluster.find((node) => node.host === hosts[host]) as DockerNode;
  const nodeId = async (host: number) =>
    (await get()).nodes.find((node) => node.itemId === hosts[host]?.id)?.id as string;

  /** A manager and two workers; the first worker gets the data. */
  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    world = new World();
    t = setup(world);
    hosts = ['a', 'b', 'c'].map((name) => world.host(name));
    const swarm = await tenant(() =>
      t.service.create(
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
    t.reconciler.onModuleDestroy();
    jest.useRealTimers();
  });

  /** The database runs and has data. */
  async function running() {
    await save(DB);
    await settle();
    Object.assign(directory(1), { data: 'filled', used: true, count: 4 });
    await pass();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
    world.log = [];
    world.notices = [];
  }

  it('creates and locks the directory first, then pins, then deploys', async () => {
    await save(DB);
    await settle();

    expect(world.log).toEqual(['create 1', 'pin add 1', 'deploy']);
    expect(await volumes()).toMatchObject([
      { key: 'data', stack: 'shop', services: ['shop_db'], itemId: hosts[1]?.id, state: 'ready', reason: null },
    ]);
    expect(world.deployed[0]).toContain(`node.labels.io.decabill.volume.${row().id}==1`);
    expect(world.deployed[0]).toContain('max_replicas_per_node: 1');
    expect(world.deployed[0]).toContain('order: stop-first');
    expect(world.deployed[0]).toContain('stop_grace_period: 2m0s');
  });

  it('stays down when the server cannot create the directory, and goes on by itself later', async () => {
    (hosts[1] as Host).createError = 63;
    await save(DB);
    await settle();

    expect(world.deployed).toEqual([]);
    expect(pinnedTo()).toEqual([]);
    expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
    expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'guard_missing' }]);

    (hosts[1] as Host).createError = undefined;
    await pass();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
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

  it('narrows the placement rules of the file to one server, or refuses a server they exclude', async () => {
    const file = `services: { db: { image: x, volumes: ["data:/d"], deploy: { placement: { constraints: ["node.hostname==host-${hosts[2]?.address}"] } } } }\nvolumes: { data: {} }`;

    await expect(save(file, [{ key: 'data', itemId: hosts[1]?.id }])).rejects.toMatchObject(code('VOLUME_PLACEMENT'));
    await save(file);
    await settle();
    expect(pinnedTo()).toEqual([2]);
    expect(world.deployed[0]).toContain('node.hostname==');
  });

  it('puts services that share a volume on one server, and refuses to split them', async () => {
    const file =
      'services: { db: { image: x, volumes: ["data:/d", "one:/1"] }, backup: { image: y, volumes: ["data:/d", "two:/2"] } }\nvolumes: { data: {}, one: {}, two: {} }';

    await expect(
      save(file, [
        { key: 'one', itemId: hosts[1]?.id },
        { key: 'two', itemId: hosts[2]?.id },
      ]),
    ).rejects.toMatchObject(code('VOLUME_PLACEMENT'));
    await save(file, [{ key: 'two', itemId: hosts[2]?.id }]);
    await settle();
    expect((await volumes()).map(({ itemId }) => itemId)).toEqual([hosts[2]?.id, hosts[2]?.id, hosts[2]?.id]);
  });

  it('asks before a global service keeps separate data on every server', async () => {
    const file =
      'services: { db: { image: x, volumes: ["data:/d"], deploy: { mode: global } } }\nvolumes: { data: {} }';

    await expect(save(file)).rejects.toMatchObject({
      response: {
        code: 'CONTAINER_SWARM_VOLUME_QUESTION',
        volumes: [expect.objectContaining({ question: 'per_server' })],
      },
    });
    await save(file, [{ key: 'data', perServer: true }]);
    await settle();
    expect(pinnedTo()).toEqual([0, 1, 2]);
    expect(world.log).toEqual(expect.arrayContaining(['create 0', 'create 1', 'create 2']));
    expect(world.deployed[0]).not.toContain('max_replicas_per_node');
  });

  describe('volumes of images', () => {
    const file = 'services: { db: { image: postgres } }';

    it('get a name on the pinned server before the first start', async () => {
      world.images['postgres'] = ['/var/lib/postgresql/data'];
      await save(file);
      await settle();

      expect(await volumes()).toMatchObject([{ key: 'db:/var/lib/postgresql/data', fromImage: true, state: 'ready' }]);
      expect(world.deployed[0]).toContain('target: /var/lib/postgresql/data');
      expect(pinnedTo()).toEqual([1]);
    });

    it('stop a stack with several replicas and an image that cannot be read', async () => {
      world.images['postgres'] = ['/data'];
      await save('services: { db: { image: postgres, deploy: { replicas: 2 } } }');
      await settle();
      expect((await get()).stacks).toMatchObject([{ state: 'failed', error: expect.stringContaining('/data') }]);

      world.images['postgres'] = null;
      await update(file);
      await settle();
      expect((await get()).stacks).toMatchObject([
        { state: 'failed', error: expect.stringContaining('cannot be read') },
      ]);
      expect(world.deployed).toEqual([]);
    });

    it('wait for a decision when a new version moves its data', async () => {
      await running();
      world.images['postgres'] = ['/var/lib/postgresql'];

      const [stack] = (await get()).stacks;

      await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect(world.log).not.toContain('deploy');
      expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
      expect((await volumes())[1]).toMatchObject({ state: 'question', reason: 'new_image_volume' });

      await decide({ action: 'start_empty' }, 1);
      expect(world.log).toContain('deploy');
      expect((await volumes())[1]).toMatchObject({ state: 'ready', itemId: hosts[1]?.id });
    });
  });

  describe('data of an earlier deployment', () => {
    it('is offered, copied on its server and only then used', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();

      expect(world.log).toEqual([]);
      expect((await get()).stacks).toMatchObject([{ state: 'blocked' }]);
      expect(await volumes()).toMatchObject([
        {
          state: 'question',
          reason: 'found_data',
          candidates: [{ itemId: hosts[2]?.id, source: 'docker:shop_data', bytes: 5000 }],
        },
      ]);
      await expect(
        decide({ action: 'take_over', itemId: hosts[1]?.id, source: 'docker:shop_data' }),
      ).rejects.toMatchObject({ status: 400 });

      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      expect(world.log).toEqual(['copy 2']);
      expect(await volumes()).toMatchObject([{ state: 'copying' }]);

      (hosts[2] as Host).copy = 'done';
      await settle();
      expect(world.log).toEqual(['copy 2', 'create 2', 'pin add 2', 'deploy']);
      expect(directory(2).data).toBe('filled');
    });

    it('is not used when the copy fails: the question comes back', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      (hosts[2] as Host).copy = 'failed';
      await settle();

      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'copy_failed', candidates: [{}] }]);
      expect(world.deployed).toEqual([]);
      await decide({ action: 'start_empty' });
      expect(world.deployed).toHaveLength(1);
    });

    it('that is still in use: says what has to be stopped first', async () => {
      (hosts[2] as Host).earlier = [EARLIER];
      await save(DB);
      await settle();
      const run = world.run.bind(world);

      jest
        .spyOn(world, 'run')
        .mockImplementation((host, script, input) =>
          script.includes('copy.source') && script.includes('DECABILL_EOF')
            ? { code: 64, stdout: '', stderr: '' }
            : run(host, script, input),
        );
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'docker:shop_data' });
      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'copy_in_use' }]);
      expect((await get()).stacks).toMatchObject([
        { state: 'blocked', error: expect.stringContaining('stop the old service first (scale it to 0)') },
      ]);
    });

    it('is not ruled out while a server does not answer', async () => {
      (hosts[2] as Host).up = false;
      await save(DB);
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'question', reason: 'server_unchecked' }]);
      expect(world.deployed).toEqual([]);

      (hosts[2] as Host).up = true;
      await pass();
      expect(world.deployed).toHaveLength(1);
    });

    it('at a path of the customer decides about the server', async () => {
      (hosts[2] as Host).earlier = ['path 100 0'];
      await save('services: { db: { image: x, volumes: ["/srv/db:/d"] } }');
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'question', reason: 'found_data', kind: 'bind' }]);
      await decide({ action: 'take_over', itemId: hosts[2]?.id, source: 'path' });
      expect(world.log).toEqual(['create 2', 'pin add 2', 'deploy']);
      expect(world.deployed[0]).toContain(`/var/lib/decabill/volumes/${row().id}/mount`);
    });
  });

  describe('a server that goes', () => {
    it('keeps the pin while it is down: one notice, no second start, over when it returns', async () => {
      await running();
      (hosts[1] as Host).up = false;
      await pass();
      await pass();
      await pass();

      expect(await volumes()).toMatchObject([{ state: 'waiting', reason: 'server_down', itemId: hosts[1]?.id }]);
      expect(world.notices.filter((notice) => notice.startsWith('swarm_volume'))).toEqual(['swarm_volume_waiting']);
      expect(pinnedTo()).toEqual([1]);
      expect(world.log).toEqual([]);

      const [stack] = (await get()).stacks;

      await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect((await get()).stacks).toMatchObject([
        { state: 'blocked', error: expect.stringContaining('its data is there') },
      ]);

      world.resolved = [];
      (hosts[1] as Host).up = true;
      await pass();
      await pass();
      expect(world.resolved).toContain('swarm_volume_waiting');
      expect((await get()).stacks).toMatchObject([{ state: 'deployed' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('needs a confirmation that names the services', async () => {
      await running();
      const node = await nodeId(1);
      const refused = {
        response: {
          code: 'CONTAINER_SWARM_LOCAL_DATA',
          volumes: [expect.objectContaining({ key: 'data', services: ['shop_db'] })],
        },
      };

      await expect(
        tenant(() => t.service.updateNode(id, node, { availability: 'drain' }, actor)),
      ).rejects.toMatchObject(refused);
      await expect(tenant(() => t.service.removeNode(id, node, {}, actor))).rejects.toMatchObject(refused);
      await expect(tenant(() => t.service.removeNode(id, node, { force: true }, actor))).rejects.toMatchObject(refused);
      await expect(tenant(() => t.service.dissolve(id, {}, actor))).rejects.toMatchObject(refused);
      expect(world.log).toEqual([]);

      await confirmed((confirm) => t.service.updateNode(id, node, { availability: 'drain', confirm }, actor));
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'waiting', reason: 'server_drained' }]);
      expect(world.notices).toEqual([]);

      // Other servers do not matter.
      await tenant(async () => t.service.removeNode(id, await nodeId(2), {}, actor));
    });

    it('needs a confirmation when a new role breaks a placement rule', async () => {
      await save(
        'services: { db: { image: x, volumes: ["data:/d"], deploy: { placement: { constraints: ["node.role==worker"] } } } }\nvolumes: { data: {} }',
      );
      await settle();
      await expect(
        tenant(async () => t.service.updateNode(id, await nodeId(1), { role: 'manager' }, actor)),
      ).rejects.toMatchObject(code('LOCAL_DATA'));
      await tenant(async () => t.service.updateNode(id, await nodeId(2), { role: 'manager' }, actor));
    });

    it('gets the pin back after it left and joined again, for the same directory only', async () => {
      await running();
      await confirmed(async (confirm) => t.service.removeNode(id, await nodeId(1), { force: true, confirm }, actor));
      await settle();
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'waiting', reason: 'server_left', itemId: hosts[1]?.id }]);
      expect(pinnedTo()).toEqual([]);

      await tenant(() => t.service.addNodes(id, [world.assign(hosts[1] as Host, 'worker')], actor));
      await settle();
      await pass();
      expect(pinnedTo()).toEqual([1]);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
      expect(world.log.filter((entry) => entry.startsWith('create'))).toEqual([]);
    });

    it('is not pinned again when it was replaced by an empty one', async () => {
      await running();
      await confirmed(async (confirm) => t.service.removeNode(id, await nodeId(1), { force: true, confirm }, actor));
      await settle();
      hosts[1]?.volumes.clear();
      await tenant(() => t.service.addNodes(id, [world.assign(hosts[1] as Host, 'worker')], actor));
      await settle();
      await pass();

      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'missing', reason: 'folder_missing' }]);
      expect(world.notices.filter((notice) => notice === 'swarm_volume_missing')).toHaveLength(1);
    });
  });

  describe('data that is wrong', () => {
    it('missing: one state and one notice, empty only when confirmed', async () => {
      await running();
      directory(1).data = 'empty';
      await pass();
      await pass();

      expect(await volumes()).toMatchObject([{ state: 'missing', reason: 'folder_empty' }]);
      expect(world.notices).toEqual(['swarm_volume_missing']);
      expect(world.log).toEqual([]);
      await expect(decide({ action: 'accept' })).rejects.toMatchObject(code('VOLUME_NOT_READY'));

      await decide({ action: 'start_empty' });
      await pass();
      expect(world.log).toEqual(['create 1']);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('missing, then restored: goes on alone', async () => {
      await running();
      directory(1).data = 'none';
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'missing' }]);
      Object.assign(directory(1), { data: 'filled', count: 1_800_000_000 });
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('hidden by another Docker volume of the same name: without its pin until that is gone', async () => {
      await running();
      directory(1).taken = true;
      await pass();
      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'failed', reason: 'name_taken' }]);

      directory(1).taken = false;
      await pass();
      expect(pinnedTo()).toEqual([1]);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });

    it('outdated: locked and without its pin until confirmed', async () => {
      await running();
      directory(1).count = 2;
      await pass();

      expect(world.log).toEqual(['hold 1', 'pin rm 1']);
      expect(world.notices).toEqual(['swarm_volume_outdated']);
      expect(await volumes()).toMatchObject([{ state: 'outdated', reason: 'older_data' }]);

      await decide({ action: 'accept' });
      // The pin comes back at once, not with the next regular look.
      expect(directory(1)).toMatchObject({ held: false, count: 5 });
      expect(pinnedTo()).toEqual([1]);
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);
    });
  });

  it('a deployed stack is shown as blocked while one of its volumes is not there', async () => {
    await running();

    const shown = async () => {
      const [stack] = (await get()).stacks;
      const detail = await tenant(() => t.workloads.getStack(id, stack?.id as string, actor));

      expect([detail.state, detail.error]).toEqual([stack?.state, stack?.error]);

      return [stack?.state, stack?.error];
    };

    expect(await shown()).toEqual(['deployed', null]);
    (hosts[1] as Host).up = false;
    await pass();
    expect(await shown()).toEqual(['blocked', expect.stringContaining('waits for the server')]);
    (hosts[1] as Host).up = true;
    Object.assign(directory(1), { data: 'none' });
    await pass();
    expect(await shown()).toEqual(['blocked', expect.stringContaining('is missing on the server')]);
    Object.assign(directory(1), { data: 'filled', count: 1_800_000_000 });
    await pass();
    expect(await shown()).toEqual(['deployed', null]);
  });

  describe('another server', () => {
    it('is refused as a plain change of the stack', async () => {
      await running();
      await expect(update(DB, [{ key: 'data', itemId: hosts[2]?.id }])).rejects.toMatchObject(code('VOLUME_PINNED'));
      await update(DB, [{ key: 'data', itemId: hosts[1]?.id }]);
    });

    it('takes the volume only when it is idle and was restored there', async () => {
      await running();
      directory(1).users = 1;
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_IN_USE'));
      directory(1).users = 0;
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_NOT_RESTORED'));
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 1, used: true, held: false, users: 0 });
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_OLDER'));
      directory(2).count = 1_800_000_000;
      await move({ itemId: hosts[2]?.id, data: 'restored' });
      await settle();

      expect(world.log).toEqual(['pin rm 1', 'hold 1', 'accept 2', 'pin add 2']);
      expect(directory(1).held).toBe(true);
      expect(await volumes()).toMatchObject([{ state: 'ready', itemId: hosts[2]?.id }]);
    });

    it('needs the word that a dead server is off; when it returns, its copy stays locked', async () => {
      await running();
      (hosts[1] as Host).up = false;
      await pass();
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 9, used: true, held: false, users: 0 });
      await expect(move({ itemId: hosts[2]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_SERVER_OFF'));
      world.log = [];
      await move({ itemId: hosts[2]?.id, data: 'restored', serverOff: true });
      await settle();
      expect(world.log).toEqual(['pin rm 1', 'accept 2', 'pin add 2']);

      (hosts[1] as Host).up = true;
      directory(1).count = 4;
      await pass();
      expect(world.log.at(-1)).toBe('hold 1');
      expect(pinnedTo()).toEqual([2]);
      expect((await volumes())[0]?.copies).toMatchObject([{ state: 'retired' }, { state: 'ready' }]);
    });

    it('starts empty only when asked to', async () => {
      await running();
      await move({ itemId: hosts[2]?.id, data: 'empty' });
      await settle();
      expect(world.log).toEqual(['pin rm 1', 'hold 1', 'create 2', 'pin add 2']);
    });
  });

  describe('new names', () => {
    it('of a volume: the data is offered and continues', async () => {
      await running();
      const renamed = DB.replaceAll('data:', 'files:').replace('data: {}', 'files: {}');
      const before = row().id;

      await expect(update(renamed)).rejects.toMatchObject({
        response: {
          code: 'CONTAINER_SWARM_VOLUME_QUESTION',
          volumes: [expect.objectContaining({ key: 'files', question: 'renamed', kept: [expect.anything()] })],
        },
      });
      await update(renamed, [{ key: 'files', volumeId: before }]);
      await settle();
      expect(await volumes()).toMatchObject([{ id: before, key: 'files', state: 'ready' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('of a service: same volume', async () => {
      await running();
      await update(DB.replace('db:', 'database:'));
      await settle();
      expect(await volumes()).toMatchObject([{ key: 'data', services: ['shop_database'], state: 'ready' }]);
      expect(world.log).toEqual(['deploy']);
    });

    it('of a stack: the data of the removed one is offered', async () => {
      await running();
      await remove();
      await settle();
      expect(await volumes()).toMatchObject([{ services: [], state: 'ready' }]);
      await expect(save(DB, undefined, 'store')).rejects.toMatchObject(code('VOLUME_QUESTION'));
      await save(DB, [{ key: 'data', volumeId: row().id }], 'store');
      await settle();
      expect(await volumes()).toMatchObject([{ stack: 'store', key: 'data', itemId: hosts[1]?.id }]);
    });

    it('starts empty beside the kept data when chosen', async () => {
      await running();
      await update(DB.replaceAll('data:', 'files:').replace('data: {}', 'files: {}'), [
        { key: 'files', startEmpty: true },
      ]);
      await settle();
      expect((await volumes()).map(({ key, services }) => [key, services.length])).toEqual([
        ['data', 0],
        ['files', 1],
      ]);
    });
  });

  describe('volumes of an image under a new name', () => {
    const file = 'services: { db: { image: postgres } }';
    let before: string;

    beforeEach(async () => {
      world.images = { postgres: ['/var/lib/postgresql/data'] };
      await save(file);
      await settle();
      Object.assign(directory(1), { data: 'filled', used: true, count: 4 });
      await pass();
      before = row().id;
      world.log = [];
    });

    const kept = () => ({ action: 'take_over', itemId: hosts[1]?.id, source: `volume:${before}` });
    const asks = async () => {
      expect(world.log).not.toContain('deploy');
      expect(world.log.filter((entry) => entry.startsWith('create'))).toEqual([]);
      expect((await volumes()).filter(({ state }) => state === 'question')).toMatchObject([
        {
          reason: 'kept_data',
          candidates: [{ source: `volume:${before}`, name: 'shop / db:/var/lib/postgresql/data' }],
        },
      ]);

      return (await volumes()).findIndex(({ state }) => state === 'question');
    };

    it('ask when the service was renamed, and continue with the kept data', async () => {
      await update('services: { database: { image: postgres } }');
      await settle();
      await decide(kept(), await asks());
      expect(world.log).toEqual(['deploy']);
      expect(await volumes()).toMatchObject([
        { id: before, key: 'database:/var/lib/postgresql/data', services: ['shop_database'], state: 'ready' },
      ]);
    });

    it.each([
      ['stack', file],
      ['stack and the service', 'services: { database: { image: postgres } }'],
    ])('ask when the %s was renamed', async (_name, next) => {
      await remove();
      await settle();
      world.log = [];
      await save(next, undefined, 'shop2');
      await settle();
      await decide(kept(), await asks());
      expect(world.log).toEqual(['deploy']);
      expect(await volumes()).toMatchObject([{ id: before, stack: 'shop2', itemId: hosts[1]?.id }]);
    });

    it('start empty only when that was chosen', async () => {
      await update('services: { database: { image: postgres } }');
      await settle();
      await decide({ action: 'start_empty' }, await asks());
      expect(world.log).toEqual(expect.arrayContaining(['create 2', 'deploy']));
      expect((await volumes()).find(({ id: volumeId }) => volumeId === before)?.services).toEqual([]);
    });
  });

  it('changes volumes and stack together or not at all', async () => {
    await running();
    const kept = row().id;
    const stacks = (t.workloads as unknown as { stacks: { requeue: unknown } }).stacks;
    const { requeue } = stacks;

    stacks.requeue = async () => {
      throw new Error('process died');
    };

    await expect(
      update(DB.replace('data:/var', 'pg:/var').replace('{ data: {} }', '{ pg: {} }'), [{ key: 'pg', volumeId: kept }]),
    ).rejects.toThrow('process died');
    stacks.requeue = requeue;

    const [stack] = (await get()).stacks;

    await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));
    await settle();
    expect(await volumes()).toMatchObject([{ id: kept, key: 'data', state: 'ready' }]);
    expect(world.log).toEqual(['deploy']);
  });

  it('does not write volumes from a file that was replaced meanwhile', async () => {
    await running();
    const [stack] = (await get()).stacks;
    const files = t.files as unknown as { run: (...args: unknown[]) => Promise<unknown> };
    const { run } = files;

    await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));

    files.run = async (...args) => {
      if (args[1] === 'storage') {
        files.run = run;
        await update('services: { web: { image: nginx } }');
      }

      return await run.apply(files, args);
    };

    await pass();
    expect(await volumes()).toMatchObject([{ key: 'data', services: [] }]);
  });

  describe('the counter never falls', () => {
    it('after a start with an empty volume: the snapshot of before is outdated', async () => {
      await running();
      directory(1).count = 1_798_700_000;
      await pass();
      directory(1).data = 'none';
      await pass();
      await decide({ action: 'start_empty' });
      expect(directory(1).count).toBe(1_798_700_001);
      Object.assign(directory(1), { data: 'filled', used: true, count: 1_798_700_900 });
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'ready' }]);

      directory(1).count = 1_798_699_000;
      await pass();
      expect(await volumes()).toMatchObject([{ state: 'outdated' }]);
      expect(pinnedTo()).toEqual([]);
    });

    it('after a move: the way back needs a restore', async () => {
      await running();
      directory(1).count = 5000;
      await pass();
      await move({ itemId: hosts[2]?.id, data: 'empty' });
      await settle();
      expect(directory(2).count).toBe(5001);
      Object.assign(directory(2), { data: 'filled', used: true, count: 5300 });
      await pass();

      for (const acceptOlder of [false, true]) {
        await expect(move({ itemId: hosts[1]?.id, data: 'restored', acceptOlder })).rejects.toMatchObject(
          code('VOLUME_NOT_RESTORED'),
        );
      }

      directory(1).count = 1_800_000_000;
      await move({ itemId: hosts[1]?.id, data: 'restored' });
      await settle();
      expect(await volumes()).toMatchObject([{ state: 'ready', itemId: hosts[1]?.id }]);
    });

    it('not even when a target was emptied right after the look at it', async () => {
      await running();
      hosts[2]?.volumes.set(row().id, { data: 'filled', count: 1_798_700_000, used: true, held: false, users: 0 });
      await move({ itemId: hosts[2]?.id, data: 'restored' });
      Object.assign(directory(2), { data: 'empty', used: false });
      await settle();
      expect(pinnedTo()).toEqual([]);
      expect(await volumes()).toMatchObject([{ state: 'moving', reason: 'folder_empty' }]);
    });
  });

  it('shows how old restored data is before a move, and afterwards', async () => {
    await running();
    const volume = {
      data: 'filled' as const,
      count: 1_798_700_000,
      used: true,
      held: false,
      users: 0,
      restored: '1798700000 1798600000',
    };

    hosts[2]?.volumes.set(row().id, { ...volume });
    const dto = { itemId: hosts[2]?.id as string, data: 'restored' as const };
    const send = (confirm?: string) =>
      tenant(() => t.workloads.moveVolume(id, row().id, { ...dto, ...(confirm ? { confirm } : {}) }, actor));
    const dates = {
      restoredAt: new Date(1_798_700_000_000).toISOString(),
      backupAt: new Date(1_798_600_000_000).toISOString(),
    };
    const refusal = await send().catch((error) => error.response);

    expect(refusal).toMatchObject({ code: 'CONTAINER_SWARM_VOLUME_RESTORED', volumes: [{ key: 'data', ...dates }] });

    // Another backup was restored since.
    (hosts[2]?.volumes.get(row().id) as HostVolume).restored = '1798700000 1798500000';
    await expect(send(refusal.confirm)).rejects.toMatchObject(code('VOLUME_RESTORED'));
    (hosts[2]?.volumes.get(row().id) as HostVolume).restored = volume.restored;
    await send(refusal.confirm);
    await settle();
    expect((await volumes())[0]?.copies[1]).toMatchObject({ state: 'ready', ...dates });
  });

  it('takes the time of a restore from the counter when there is no note', async () => {
    await running();
    directory(1).count = 5;
    await pass();
    expect((await volumes())[0]?.copies[0]?.restoredAt).toBeNull();
    const at = Math.floor(Date.now() / 1000) + 10;

    await settle(20_000);
    directory(1).count = at;
    await pass();
    expect((await volumes())[0]?.copies[0]).toMatchObject({
      restoredAt: new Date(at * 1000).toISOString(),
      backupAt: null,
    });
  });

  describe('never two containers with the same data', () => {
    it('a renamed stack waits for the containers of the old one, and says when that takes long', async () => {
      await running();
      const kept = row().id;

      directory(1).users = 1;
      world.stopping = true;
      await remove();
      await settle();
      expect((await get()).stacks).toMatchObject([{ state: 'removing', error: expect.stringContaining('stopping') }]);
      await save(DB, [{ key: 'data', volumeId: kept }], 'shop2');
      world.stopping = false;
      await settle();
      expect(world.log).not.toContain('deploy');
      expect((await get()).stacks).toMatchObject([
        { name: 'shop2', state: 'blocked', error: expect.stringContaining('still used by the container old_db.1') },
      ]);
      expect(world.notices).toEqual([]);

      await settle(6 * 60_000);
      await pass();
      await pass();
      expect(world.log).not.toContain('deploy');
      expect(world.notices.filter((notice) => notice === 'swarm_stack_failed')).toHaveLength(1);

      directory(1).users = 0;
      await pass();
      expect(world.log.at(-1)).toBe('deploy');
      expect((await get()).stacks).toMatchObject([{ name: 'shop2', state: 'deployed', error: null }]);
    });

    it('reports a removed stack whose containers do not stop, until they have', async () => {
      await running();
      world.stopping = true;
      await remove();
      await settle(6 * 60_000);
      await pass();
      expect((await get()).stacks).toMatchObject([
        { state: 'removing', error: expect.stringContaining('takes longer') },
      ]);
      expect(world.notices.filter((notice) => notice === 'swarm_stack_failed')).toHaveLength(1);
      world.resolved = [];
      world.stopping = false;
      await pass();
      expect((await get()).stacks).toEqual([]);
      expect(world.resolved).toContain('swarm_stack_failed');
    });

    it('a move looks at every volume that goes along', async () => {
      await save(
        'services: { x: { image: a, volumes: ["one:/1", "two:/2"] }, y: { image: a, volumes: ["two:/2"] } }\nvolumes: { one: {}, two: {} }',
      );
      await settle();
      const [one, two] = [...world.volumeRows.values()] as ContainerSwarmVolumeEntity[];
      const at = hosts.findIndex((host) => host.id === one?.itemId);
      const target = hosts.findIndex((_, index) => index !== at);

      for (const volume of [one, two]) {
        Object.assign(hosts[at]?.volumes.get(volume?.id as string) as HostVolume, { data: 'filled', used: true });
        hosts[target]?.volumes.set(volume?.id as string, {
          data: 'filled',
          count: 1_798_700_000,
          used: true,
          held: false,
          users: 0,
        });
      }

      (hosts[at]?.volumes.get(two?.id as string) as HostVolume).users = 1;
      await expect(move({ itemId: hosts[target]?.id, data: 'restored' })).rejects.toMatchObject(code('VOLUME_IN_USE'));
      expect(world.log).not.toContain('pin rm 1');
    });
  });

  describe('an answer', () => {
    it('only counts for the servers that were shown', async () => {
      await save('services: { g: { image: a, volumes: ["d:/d"], deploy: { mode: global } } }\nvolumes: { d: {} }', [
        { key: 'd', perServer: true },
      ]);
      await settle();

      for (const host of hosts) {
        for (const volume of host.volumes.values()) Object.assign(volume, { data: 'filled', used: true, count: 4 });
      }

      await pass();
      const added = world.host('d', { earlier: ['docker:shop_d 5000 0'] });

      hosts.push(added);
      await tenant(() => t.service.addNodes(id, [world.assign(added, 'worker')], actor));
      await settle(60_000);
      directory(1).data = 'none';
      await pass();
      expect((await volumes())[0]?.question).toEqual({
        state: 'question',
        reason: 'found_data',
        itemIds: [added.id],
        unchecked: [],
      });
      world.log = [];
      await decide({ action: 'start_empty' });
      await pass();
      expect(world.log).toContain('create 3');
      expect(world.log).not.toContain('create 1');
      expect(await volumes()).toMatchObject([
        { state: 'missing', question: { state: 'missing', itemIds: [hosts[1]?.id] } },
      ]);
    });

    it('to an earlier state is refused with the new one', async () => {
      await running();
      directory(1).data = 'none';
      await pass();
      const question = (await volumes())[0]?.question;

      Object.assign(directory(1), { data: 'filled', count: 2 });
      await pass();
      await expect(decide({ action: 'start_empty', question })).rejects.toMatchObject({
        response: { code: 'CONTAINER_SWARM_VOLUME_CHANGED', volumes: [{ state: 'outdated' }] },
      });
    });

    it('to a change of a server covers exactly the listed volumes', async () => {
      await running();
      const node = await nodeId(1);
      const drain = (confirm?: string) =>
        tenant(() => t.service.updateNode(id, node, { availability: 'drain', confirm }, actor));
      const { confirm } = await drain().catch((error) => error.response);

      await save(
        'services: { web: { image: a, volumes: ["files:/f"] } }\nvolumes: { files: {} }',
        [{ key: 'files', itemId: hosts[1]?.id }],
        'web',
      );
      await settle();
      const again = await drain(confirm).catch((error) => error.response);

      expect(again).toMatchObject({
        code: 'CONTAINER_SWARM_LOCAL_DATA',
        volumes: [{ key: 'data' }, { key: 'files' }],
      });
      await expect(drain('true')).rejects.toMatchObject(code('LOCAL_DATA'));
      await drain(again.confirm);
    });
  });

  describe('images with unusual volumes', () => {
    it.each([
      ['too many', Array.from({ length: 3000 }, (_, index) => `/v${index}`), 'declares 3000 volumes'],
      ['a very long path', [`/${'x'.repeat(400)}`], 'too long'],
    ])('are refused: %s', async (_name, paths, text) => {
      world.images = { postgres: paths };
      await save('services: { db: { image: postgres } }');
      await settle();
      expect(world.volumeRows.size).toBe(0);
      expect((await get()).stacks).toMatchObject([{ state: 'failed', error: expect.stringContaining(text) }]);
    });

    it('a new one offers what the running container has at its path', async () => {
      await running();
      const source = `docker:${'ab'.repeat(32)}`;

      world.images = { postgres: ['/var/lib/extra'] };
      (hosts[1] as Host).earlier = [`${source} 5000 1`];
      const [stack] = (await get()).stacks;

      await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));
      await settle();
      expect((await volumes())[1]).toMatchObject({
        state: 'question',
        reason: 'new_image_volume',
        candidates: [{ itemId: hosts[1]?.id, source }],
      });
      (hosts[1] as Host).copy = 'done';
      await decide({ action: 'take_over', itemId: hosts[1]?.id, source }, 1);
      expect(world.log.at(-1)).toBe('deploy');
    });
  });

  it('refuses more volumes than a swarm can have', async () => {
    const names = Array.from({ length: 201 }, (_, index) => `v${index}`);

    await expect(
      save(
        `services: { x: { image: a, volumes: [${names.map((name) => `"${name}:/${name}"`).join()}] } }\nvolumes: { ${names.map((name) => `${name}: {}`).join()} }`,
      ),
    ).rejects.toMatchObject(code('LIMIT_REACHED'));
  });

  it('compares the data as soon as a server is back, not only with the next job', async () => {
    await running();
    (hosts[1] as Host).up = false;
    await pass();
    await settle(20_000);
    directory(1).count = 2;
    (hosts[1] as Host).up = true;
    await settle(8_000);
    expect(world.log).toEqual(['hold 1', 'pin rm 1']);
    expect(await volumes()).toMatchObject([{ state: 'outdated' }]);
  });

  it('shows services that Swarm no longer starts', async () => {
    await running();
    world.stopped = ['shop_db', 'other_db'];
    await pass();
    expect((await get()).stacks).toMatchObject([{ stoppedServices: ['shop_db'] }]);
    const [stack] = (await get()).stacks;

    world.stopped = [];
    await tenant(() => t.workloads.redeployStack(id, stack?.id as string, actor));
    await settle();
    expect((await get()).stacks).toMatchObject([{ state: 'deployed', stoppedServices: [] }]);
  });

  it('checks scale and restart of any service', async () => {
    await running();
    const service = 'abcdefghijklmnopqrstuvwxy';
    const spec = (mounts: object[], constraints: string[] = []) => ({
      Name: 'shop_db',
      TaskTemplate: { ContainerSpec: { Mounts: mounts }, Placement: { Constraints: constraints } },
    });
    const volume = row().id;
    const managed = {
      Type: 'volume',
      Source: `dcb_${volume.replaceAll('-', '')}`,
      VolumeOptions: { DriverConfig: { Options: { device: `/var/lib/decabill/volumes/${volume}/mount` } } },
    };
    const pin = [`node.labels.io.decabill.volume.${volume}==1`];
    const scale = (replicas: number) => tenant(() => t.workloads.scaleService(id, service, replicas, actor));
    const restart = () => tenant(() => t.workloads.restartService(id, service, actor));

    world.serviceSpec = spec([managed], pin);
    await expect(scale(2)).rejects.toMatchObject(code('VOLUME_REPLICAS'));
    await scale(0);
    await restart();

    world.serviceSpec = spec([managed]);
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));
    world.serviceSpec = spec([{ Type: 'volume', Source: 'plain' }]);
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));
    await scale(0);

    world.serviceSpec = spec([managed], pin);
    directory(1).data = 'none';
    await pass();
    await expect(restart()).rejects.toMatchObject(code('VOLUME_NOT_READY'));

    world.serviceSpec = spec([]);
    await scale(5);
  });

  it('forgets volumes that never had a directory, and says nothing to strangers', async () => {
    (hosts[1] as Host).createError = 62;
    await save(DB);
    await settle();
    const stranger = { userId: 'user-2', actorUserId: 'user-2' };

    await expect(tenant(() => t.workloads.listVolumes(id, stranger))).rejects.toMatchObject({ status: 404 });
    await expect(
      tenant(() => t.workloads.decideVolume(id, row().id, { action: 'start_empty' } as never, stranger)),
    ).rejects.toMatchObject({ status: 404 });
    await update('services: { web: { image: nginx } }');
    expect(world.volumeRows.size).toBe(0);
    expect(nodeOf(1).labels.size).toBe(0);
  });

  it('shows a stack before it is saved and saves nothing', async () => {
    const { volumes: preview } = await tenant(() =>
      t.workloads.previewStack(id, { name: 'shop', composeYaml: DB }, actor),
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
