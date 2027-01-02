import { servicesOf } from '../../testing/fake-swarms.testing';
import { refused, type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, type Server, SWARM } from '../../testing/store-servers.testing';

describe('applications in swarms', () => {
  let { world, entry, other, t, install, run, row, choose, ingressOn, gateway } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, entry, other, t, install, run, row, choose, ingressOn, gateway } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

  describe('web addresses', () => {
    const http = { web: { enabled: true, kind: 'custom', fqdn: 'shop.example.com' } };

    beforeEach(async () => {
      await ingressOn(entry);
    });

    it('need an entry server with the store', async () => {
      await expect(install({ http })).rejects.toMatchObject(refused('APP_STORE_SWARM_ENTRY_MISSING'));
      await expect(choose(other)).rejects.toMatchObject(
        refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'store_missing' }),
      );
      await install();
      expect(row()?.bindings.http['web'].enabled).toBe(false);
    });

    it('lead to the services through a gateway beside the ingress of the server', async () => {
      await choose(entry);
      await install({ http });
      await run();

      const { composeYaml } = gateway(entry) ?? { composeYaml: '' };

      expect(composeYaml).toContain('Host(`shop.example.com`)');
      expect(servicesOf(composeYaml)['decabill-web-gateway'].image).toBe('traefik:v3.8.3');
      expect(row()).toMatchObject({ status: 'running', webServer: { itemId: entry.item.id } });
      expect((await tenant(() => t.service.overview(SWARM, customer))).webEntry).toMatchObject({
        mode: 'single',
        servers: [{ itemId: entry.item.id, state: 'ready', problem: null }],
        hostnames: [{ fqdn: 'shop.example.com', installationName: 'one' }],
      });

      await tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer));
      await run(2);
      expect(entry.projects.size).toBe(0);
      expect(world.swarms.networks.size).toBe(0);
      expect(world.cleanupRows.size).toBe(0);
      expect(world.names.size).toBe(0);
    });

    it('a name is used once on the server, whether by the server itself or a swarm', async () => {
      await tenant(() =>
        t.installations.create({
          name: 'local',
          subscriptionId: entry.item.subscriptionId,
          subscriptionItemId: entry.item.id,
          bindings: { ports: {}, http, dependencies: {}, networks: [] },
        } as never),
      );
      await choose(entry);
      await expect(install({ http })).rejects.toMatchObject({ message: expect.stringContaining('already used') });
    });

    it('of a swarm are taken for the server as well', async () => {
      await choose(entry);
      await install({ http });

      const service = await tenant(() => t.swarmAccess.find(SWARM)).then((context) =>
        tenant(() => t.swarmAccess.entryService(context as never)),
      );

      await expect(
        tenant(() =>
          t.planner.buildBindings(
            (world.templates.get('shop@1.0.0') as { manifest: never }).manifest,
            { http } as never,
            service,
            customer,
          ),
        ),
      ).rejects.toMatchObject({ message: expect.stringContaining('already used') });
    });

    it('hostnames cannot bring rules of their own', async () => {
      await choose(entry);

      for (const fqdn of [
        'a.example.com`) || Host(`b.example.com',
        'a.example.com\n',
        '*.example.com',
        'a b.example',
      ]) {
        const result = await install({ http: { web: { ...http.web, fqdn } } }).catch(() => null);

        expect(result?.bindings.http['web'].fqdn ?? 'a.example.com').toBe('a.example.com');
      }
    });

    it('report a gateway that does not run', async () => {
      await choose(entry);
      await install({ http });
      await run();
      (gateway(entry) as { state: string }).state = 'exited';
      await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));
      expect(row()?.webError).toContain('does not run (exited)');
      await tenant(() => t.swarmRunner.collectTenant());
      expect(row()).toMatchObject({
        status: 'degraded',
        statusCode: 'web_entry_problem',
        statusMessage: expect.stringContaining('exited'),
      });
      (gateway(entry) as { state: string }).state = 'running';
      await tenant(() => t.webEntry.reconcile(Date.now() + 1_200_000));
      expect(world.entryRows.get(SWARM)).toMatchObject({ state: 'ready', problem: null, error: null });
    });

    it('a server that is switched off is reported, with everything nobody reaches any more, and its return as well', async () => {
      const node = () => (world.swarms.infos.get(SWARM) as { nodes: Array<{ state: string }> }).nodes[0];
      const web = async () => (await tenant(() => t.service.overview(SWARM, customer))).webEntry.servers[0];

      await choose(entry);
      await install({ http });
      await install({ name: 'two', http: { web: { enabled: true, kind: 'custom', fqdn: 'two.example.net' } } });
      await install({ name: 'three', http: { web: { enabled: false } } });
      await run();
      world.events = [];
      node().state = 'unreachable';
      entry.reachable = false;
      world.swarms.down = ['as-two'];
      expect(await web()).toMatchObject({ state: 'problem', problem: 'unreachable' });
      jest.setSystemTime(Date.now() + 600_000);
      await tenant(() => t.swarmRunner.reconcileTenant());

      expect(row()).toMatchObject({
        status: 'degraded',
        statusCode: 'web_entry_problem',
        statusMessage: expect.stringContaining('cannot be reached'),
      });
      expect(row('two')).toMatchObject({ status: 'stopped', statusCode: 'services_down', runningCount: 0 });
      expect(row('three')).toMatchObject({ status: 'running' });
      expect(world.events.map(({ type, data }) => [type, data.name, data.operation, data.swarmId])).toEqual([
        ['app_installation.failed', 'one', 'status', SWARM],
        ['app_installation.failed', 'two', 'status', SWARM],
      ]);
      expect(world.mails).toEqual([
        expect.objectContaining({
          installationName: 'one, two',
          serviceName: 'shop',
          operation: 'status',
          inSwarm: true,
        }),
      ]);

      await expect(choose(null)).rejects.toMatchObject(refused('APP_STORE_SWARM_ENTRY_NAMES'));
      node().state = 'ready';
      entry.reachable = true;
      world.swarms.down = [];
      // At once: a server that is back does not wait for the next regular look.
      jest.setSystemTime(Date.now() + 1_000);
      await tenant(() => t.swarmRunner.reconcileTenant());
      expect(await web()).toMatchObject({ state: 'ready', problem: null });
      expect([row(), row('two')]).toEqual([
        expect.objectContaining({ status: 'running', statusCode: null, webError: null }),
        expect.objectContaining({ status: 'running', runningCount: 1 }),
      ]);
      expect(world.resolved).toEqual([
        `app_installation.failed:${row()?.id}`,
        `app_installation.failed:${row('two')?.id}`,
      ]);
      expect(world.mails).toHaveLength(1);
    });

    it('a server that cannot be reached cannot be chosen', async () => {
      (world.swarms.infos.get(SWARM) as { nodes: Array<{ state: string }> }).nodes[0].state = 'unreachable';
      await expect(choose(entry)).rejects.toMatchObject(
        refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'unreachable' }),
      );
    });

    it('a server that left is reported, not replaced', async () => {
      await choose(entry);
      await install({ http });
      await run();
      world.swarm([other, world.server('c')]);
      await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));

      const overview = await tenant(() => t.service.overview(SWARM, customer));

      expect(overview.webEntry.servers).toEqual([
        expect.objectContaining({ itemId: entry.item.id, state: 'problem', problem: 'left_swarm' }),
      ]);
    });

    describe('on another entry server', () => {
      let next: Server;

      beforeEach(async () => {
        next = world.server('c', ['application-store', 'container-manager', 'dns-manager']);
        entry.modules.push('dns-manager');
        world.swarm([entry, other, next]);
        await ingressOn(next);
        world.grants = {
          [entry.item.subscriptionId]: [{ id: 'g1', root: 'example.com', writable: true }],
          [next.item.subscriptionId]: [{ id: 'g2', root: 'example.com', writable: true }],
        };
        await choose(entry);
        await install({ http: { web: { enabled: true, kind: 'dns', grantId: 'g1', recordName: 'shop' } } });
        await install({ name: 'two', http: { web: { enabled: true, kind: 'random' } } });
        await run();
      });

      it('records, random addresses and routes move, the former server is cleaned up', async () => {
        expect(world.records).toEqual([expect.objectContaining({ name: 'shop.example.com', content: '203.0.113.1' })]);
        await choose(next);
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());

        expect(world.records).toEqual([
          expect.objectContaining({
            name: 'shop.example.com',
            content: '203.0.113.3',
            subscriptionId: next.item.subscriptionId,
          }),
        ]);
        expect(world.leases).toEqual([
          expect.objectContaining({ itemId: next.item.id, dnsRecordRef: 'calm-fox-1=203.0.113.3' }),
        ]);
        expect(gateway(entry)).toBeUndefined();
        expect(gateway(next, 'two')?.composeYaml).toContain('calm-fox-1.apps.example');
        expect(world.entryRows.get(SWARM)).toMatchObject({ state: 'ready', follow: [] });
        expect(world.cleanupRows.size).toBe(0);
        expect(row()?.webServer?.itemId).toBe(next.item.id);
      });

      it('an application that waits is prepared again for the new server', async () => {
        world.swarms.next = { state: 'blocked', error: 'b is off' };
        await tenant(() => t.service.remove(SWARM, row()?.id as string, {}, customer));
        await run(2);
        await install({ name: 'three', http: { web: { enabled: true, kind: 'service' } } });
        await run(2);
        expect(row('three')?.status).toBe('waiting');
        world.swarms.next = {};
        await choose(next);
        await run();
        expect(row('three')).toMatchObject({ status: 'running', routes: [{ fqdn: expect.stringMatching(/^c\./) }] });
        expect(gateway(next, 'three')?.composeYaml).toContain('Host(`c.');
      });

      it('what only waits for its containers is prepared again as well, an update with its own addresses', async () => {
        world.swarms.broken = ['acme/shop:1', 'acme/shop:2'];
        await install({ name: 'three', http: { web: { enabled: true, kind: 'service' } } });
        await tenant(() => t.service.update(SWARM, row()?.id as string, { version: '1.1.0' } as never, customer));
        await run(3);
        expect([row()?.status, row('three')?.status]).toEqual(['updating', 'installing']);
        await choose(next);
        world.swarms.broken = [];
        await run();
        await tenant(() => t.swarmRunner.reconcileTenant());
        await run();
        expect(row()).toMatchObject({ status: 'running', version: '1.1.0', webServer: { itemId: next.item.id } });
        expect(row()?.bindings.http['web']).toMatchObject({ grantId: 'g2', fqdn: 'shop.example.com' });
        expect(row('three')).toMatchObject({ status: 'running', routes: [{ fqdn: expect.stringMatching(/^c\./) }] });
        // The step before the update was done once.
        expect(world.swarms.commands).toEqual(['as-one_web: dump --all', 'as-one_web: migrate']);
      });

      it('a name whose domain is not there keeps everything as it is', async () => {
        world.grants[next.item.subscriptionId] = [];
        await expect(choose(next)).rejects.toMatchObject(
          refused('APP_STORE_SWARM_ENTRY_NAMES', {
            hostnames: [expect.objectContaining({ fqdn: 'shop.example.com', reasonCode: 'domain_missing' })],
          }),
        );
        expect(world.entryRows.get(SWARM)?.servers[0].itemId).toBe(entry.item.id);
        expect(row()?.bindings.http['web']).toMatchObject({ grantId: 'g1' });
      });

      it('a former server that is off is cleaned up later', async () => {
        entry.reachable = false;
        await choose(next);
        await run(2);
        await tenant(() => t.webEntry.reconcile(Date.now() + 600_000));
        expect([...world.cleanupRows.values()].map(({ kind, itemId }) => [kind, itemId])).toEqual([
          ['gateway', entry.item.id],
          ['gateway', entry.item.id],
        ]);
        entry.reachable = true;
        await tenant(() => t.webEntry.reconcile(Date.now() + 1_200_000));
        expect(world.cleanupRows.size).toBe(0);
        expect(gateway(entry)).toBeUndefined();
      });

      it('nothing leads to a server that is deleted', async () => {
        await tenant(() => t.webEntry.serverGoes(entry.item.subscriptionId));
        expect(world.records).toEqual([]);
        expect(world.leases).toEqual([expect.objectContaining({ dnsRecordRef: null })]);
      });
    });
  });
});
