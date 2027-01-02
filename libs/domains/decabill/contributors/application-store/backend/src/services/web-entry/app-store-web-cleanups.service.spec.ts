import { swarmWebNetworkName, webGatewayProject } from '@forepath/decabill/shared/util-app-store';

import { tenant, type Stage, stage, choose, install, row, run } from '../../testing/kill-stage.testing';
import { customer, gatewayOf, type Server, SWARM } from '../../testing/store-servers.testing';

describe('two requests at the same time', () => {
  let s: Stage;
  const reasons = async (requests: Array<Promise<unknown>>) =>
    (await Promise.allSettled(requests)).map((result) =>
      result.status === 'fulfilled' ? 'accepted' : (result.reason.response?.code ?? String(result.reason)),
    );

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    s = await stage();
  });
  afterEach(() => jest.useRealTimers());

  it('only one change of an application is accepted', async () => {
    await install(s);
    await run(s, 4);

    const id = row(s)?.id as string;

    expect(
      (
        await reasons([
          tenant(() => s.t.service.change(SWARM, id, { values: { GREETING: 'x' } } as never, customer)),
          tenant(() => s.t.service.remove(SWARM, id, {}, customer)),
          tenant(() => s.t.service.remove(SWARM, id, {}, customer)),
        ])
      ).sort(),
    ).toEqual(['APP_STORE_INSTALLATION_BUSY', 'APP_STORE_INSTALLATION_BUSY', 'accepted']);
  });

  it('a name and a host name are given once', async () => {
    expect((await reasons([install(s, 'one', 'a'), install(s, 'one', 'b')])).sort()).toEqual([
      'APP_STORE_NAME_TAKEN',
      'accepted',
    ]);
    expect((await reasons([install(s, 'two', 'c'), install(s, 'three', 'c')])).sort()).toEqual([
      'APP_STORE_INVALID_VALUES',
      'accepted',
    ]);
  });

  it('an installation and another entry server', async () => {
    const result = await reasons([install(s), choose(s, s.next)]);

    expect(result).toContain('accepted');
    await run(s);

    const { servers } = [...s.world.entryRows.values()][0];
    const app = row(s);

    if (app) expect([app.status, app.webServer?.itemId]).toEqual(['running', servers[0].itemId]);
  });
});

describe('web addresses of several applications', () => {
  let s: Stage;

  beforeEach(async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    s = await stage();
  });
  afterEach(() => jest.useRealTimers());

  it('have a gateway and a network of their own, and a change leaves the others alone', async () => {
    await install(s, 'one', 'a');
    await run(s, 4);
    await install(s, 'two', 'b');
    await run(s, 4);

    const [one, two] = [gatewayOf(s.entry, row(s, 'one')?.id), gatewayOf(s.entry, row(s, 'two')?.id)];

    expect(one?.deploys).toBe(1);
    expect(one?.composeYaml).not.toContain('b.example.com');
    expect(two?.composeYaml).toContain(swarmWebNetworkName(row(s, 'two')?.id as string));
    expect(s.world.swarms.networks.size).toBe(2);
  });

  it('a broken route only concerns its own application', async () => {
    await install(s, 'one', 'a');
    await install(s, 'two', 'b');
    await run(s, 4);

    const one = s.world.installationRows.get(row(s, 'one')?.id as string);

    Object.assign(one as object, { routes: [{ ...one?.routes[0], fqdn: 'x`) || Host(`y' }], gateways: {} });
    await tenant(() => s.t.service.remove(SWARM, row(s, 'two')?.id as string, {}, customer));
    await install(s, 'three', 'c');
    await run(s, 6);
    expect(row(s, 'one')?.webError).toContain('Invalid hostname');
    expect(row(s, 'three')).toMatchObject({ status: 'running', webError: null });
    expect(gatewayOf(s.entry, row(s, 'three')?.id)?.state).toBe('running');
    await tenant(() => s.t.swarmRunner.collectTenant());
    expect(row(s, 'one')).toMatchObject({
      status: 'degraded',
      statusCode: 'web_entry_problem',
      statusMessage: expect.stringContaining('Invalid hostname'),
    });
  });

  it('a server that was the entry for a moment keeps nothing', async () => {
    await install(s);
    await run(s, 4);
    await choose(s, s.next);

    // The former server is being cleaned up while the choice is taken back and repeated.
    const reconcile = tenant(() => s.t.swarmRunner.reconcileTenant());

    await choose(s, s.entry).catch(() => undefined);
    await reconcile;
    await run(s);

    const { servers } = [...s.world.entryRows.values()][0];
    const current = s.world.servers.find(({ item }) => item.id === servers[0].itemId) as Server;
    const former = s.world.servers.find((server) => server !== current) as Server;

    expect([current.projects.size, former.projects.size]).toEqual([1, 0]);
    expect(row(s)?.webServer?.itemId).toBe(current.item.id);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('names stay with the application when its server is chosen again while the gateway is removed', async () => {
    await install(s);
    await run(s, 4);
    await choose(s, s.next);

    const id = row(s)?.id as string;
    const names = () => [...s.world.names].filter(([, owner]) => owner === id).map(([name]) => name);
    const before = names().filter((name) => name.startsWith(s.entry.item.id));
    const release = s.t.changes.releaseNames;
    let back: unknown;

    // Just before the names are released.
    s.t.changes.releaseNames = async (...input: Parameters<typeof release>) => {
      back ??= await choose(s, s.entry);

      return await release(...input);
    };

    await tenant(() => s.t.swarmRunner.reconcileTenant());
    s.t.changes.releaseNames = release;
    expect(before.length).toBeGreaterThan(0);
    expect(names()).toEqual(expect.arrayContaining(before));
    await run(s);
    expect(names().sort()).toEqual(before.sort());
    expect(gatewayOf(s.entry, id)?.state).toBe('running');
  });

  it('containers that only carry the labels of a gateway are left alone', async () => {
    await install(s, 'one', 'a');
    await run(s, 4);

    const id = '99999999-9999-4999-8999-999999999999';
    const removeNetwork = jest.spyOn(s.world.swarms, 'removeNetwork');

    s.entry.projects.set(webGatewayProject(id), {
      composeYaml: '',
      owner: id,
      state: 'running',
      deploys: 1,
      foreign: true,
    });
    await run(s, 2);
    expect(s.entry.projects.has(webGatewayProject(id))).toBe(true);
    expect(s.world.cleanupRows.size).toBe(0);
    expect(removeNetwork).not.toHaveBeenCalled();
    expect(row(s, 'one')).toMatchObject({ status: 'running', webError: null });
  });

  it('after a failed installation no record leads to the server and no network is left', async () => {
    s.world.swarms.next = { state: 'failed', error: 'invalid mount' };
    await install(s);
    await run(s, 1);
    // Docker has taken nothing of it.
    s.world.swarms.stacks.clear();
    await run(s, 3);
    expect(row(s)).toMatchObject({ status: 'failed', statusCode: 'deploy_failed' });
    expect(s.world.records).toEqual([]);
    expect(s.world.swarms.networks.size).toBe(0);
    expect(s.world.cleanupRows.size).toBe(0);

    // The name is still its own, and the installation can be repeated.
    s.world.swarms.next = {};
    await tenant(() => s.t.service.redeploy(SWARM, row(s)?.id as string, customer));
    await run(s);
    expect(row(s)).toMatchObject({ status: 'running' });
    expect(s.world.records).toEqual([expect.objectContaining({ name: 'shop.example.com' })]);
  });

  it('records the provider does not remove are remembered after the application is gone', async () => {
    await install(s);
    await run(s, 4);
    s.world.dnsBroken = true;
    await tenant(() => s.t.service.remove(SWARM, row(s)?.id as string, {}, customer));
    await run(s, 4);
    expect(row(s)).toBeUndefined();
    expect([...s.world.cleanupRows.values()].map(({ kind }) => kind)).toEqual(['names']);
    s.world.dnsBroken = false;
    await run(s, 2);
    expect(s.world.records).toEqual([]);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('a deleted entry server: every application is asked for, and repeated until it worked', async () => {
    await install(s, 'one', 'a');
    await install(s, 'two', 'b');
    await run(s, 4);
    s.world.dnsBroken = true;
    expect(await tenant(() => s.t.webEntry.serverGoes(s.entry.item.subscriptionId))).toBe(false);
    expect(s.world.cleanupRows.size).toBe(2);
    s.entry.item.provisioningStatus = 'failed';
    s.world.dnsBroken = false;
    await run(s, 2);
    expect(s.world.records).toEqual([]);
    expect(s.world.cleanupRows.size).toBe(0);
  });

  it('an application that lost its operation can be used again', async () => {
    await install(s);
    await run(s, 4);
    Object.assign(s.world.installationRows.get(row(s)?.id as string) as object, {
      status: 'removing',
      updatedAt: new Date(Date.now() - 600_000),
    });
    await tenant(() => s.t.swarmRunner.collectTenant());
    expect(row(s)?.status).toBe('running');
  });
});
