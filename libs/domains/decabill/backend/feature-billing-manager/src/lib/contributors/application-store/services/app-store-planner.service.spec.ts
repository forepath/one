import { parseManifest } from '@forepath/decabill/shared/util-app-store';
import { BadRequestException } from '@nestjs/common';

import { PortClaimsService } from '../../../contributor-host/port-claims.service';

import { AppStorePlannerService, secureRandomString } from './app-store-planner.service';

const MANIFEST = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: 1.0.0
appVersion: "1"
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: URL, value: "\${http.web.url}" }
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080 }
http:
  - { name: web, service: web, port: 8080 }
dependencies:
  - name: cache
    app: valkey
    version: ">=1.0.0"
    bundled: { services: [cache] }
    provides:
      HOST: { bundled: "\${host.cache}", app: "\${app.outputs.HOST}" }
`);
const COMPOSE = `services:
  web:
    image: ghcr.io/acme/shop:1.0
    environment: { SECRET: "\${SECRET}", URL: "\${URL}" }
  cache:
    image: valkey/valkey:9.0.6
`;

describe('AppStorePlannerService', () => {
  let installations: Record<string, jest.Mock>;
  let access: Record<string, jest.Mock>;
  let dnsApi: Record<string, jest.Mock>;
  let hostOptions: { load: jest.Mock };
  let planner: AppStorePlannerService;
  let portClaims: PortClaimsService;
  const service = {
    subscription: { id: 'sub-1' },
    item: { id: 'item-1', hostname: 'abc', dnsZoneId: null, serverInfoSnapshot: { publicIp: '203.0.113.5' } },
    ownerUserId: 'user-1',
    asAdmin: false,
    modules: { dnsManager: true, networkManager: false, interconnect: false, containerManager: true },
  };
  const actor = { userId: 'user-1' };

  beforeEach(() => {
    installations = { findByItem: jest.fn(async () => []), findByItemAndId: jest.fn(async () => null) };
    access = {
      serviceFqdn: jest.fn(async () => 'abc.spirde.com'),
      publicIpv4: jest.fn(() => '203.0.113.5'),
    };
    dnsApi = {
      overview: jest.fn(async () => ({
        grants: [
          { id: 'grant-1', root: 'acme.spirde.com', writable: true },
          { id: 'grant-ro', root: 'ro.spirde.com', writable: false },
        ],
      })),
    };
    hostOptions = {
      load: jest.fn(async () => ({
        addresses: [
          { address: '10.0.0.2', family: 'ipv4', interface: 'ens10', kind: 'private' },
          { address: '10.200.0.1', family: 'ipv4', interface: 'dic-0a1b2c3d', kind: 'interconnect' },
          { address: '203.0.113.7', family: 'ipv4', interface: 'eth0', kind: 'public' },
        ],
        networks: [{ name: 'shared-net', driver: 'bridge', scope: 'local', internal: false, project: 'mine' }],
      })),
    };
    portClaims = new PortClaimsService();
    planner = new AppStorePlannerService(
      installations as never,
      access as never,
      hostOptions as never,
      portClaims,
      dnsApi as never,
    );
  });

  const build = (request: object) => planner.buildBindings(MANIFEST, request, service as never, actor);
  const issuesOf = async (request: object) => {
    try {
      await build(request);

      return [];
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);

      return ((error as BadRequestException).getResponse() as { issues: Array<{ key: string }> }).issues.map(
        (issue) => issue.key,
      );
    }
  };

  it('defaults to private ports, the service hostname and bundled dependencies', async () => {
    expect(await build({})).toEqual({
      ports: { api: { mode: 'private', hostPort: null, address: '', protocol: 'tcp', count: 1 } },
      http: { web: { enabled: true, kind: 'service', fqdn: 'abc.spirde.com' } },
      dependencies: { cache: { mode: 'bundled' } },
      networks: [],
      limits: {},
    });
  });

  describe('resource limits', () => {
    const LIMITED = COMPOSE.replace(
      '    image: valkey/valkey:9.0.6',
      '    image: valkey/valkey:9.0.6\n    deploy: { resources: { limits: { memory: 256M, pids: 100 } } }',
    );
    const MIB = 1024 * 1024;
    const suggestion = { cpus: null, memoryBytes: 256 * MIB, pids: 100 };
    const none = { cpus: null, memoryBytes: null, pids: null };
    /** `stored`: limits of an installed application (null: installed before limits existed); left out: new. */
    const plan = (limits: object | undefined, stored?: object | null) =>
      planner.buildBindings(
        MANIFEST,
        (limits ? { limits } : {}) as never,
        service as never,
        actor,
        stored === undefined
          ? undefined
          : {
              installationId: 'inst-1',
              bindings: {
                ports: {},
                http: {},
                dependencies: {},
                networks: [],
                ...(stored ? { limits: stored } : {}),
              } as never,
            },
        'app',
        { composeYaml: LIMITED },
      );

    it('stores only what differs from the suggestions', async () => {
      const web = { cpus: 0.5, memoryBytes: 512 * MIB, pids: null };

      expect((await plan({ web, cache: suggestion })).limits).toEqual({ web });
      expect((await plan({ cache: none })).limits).toEqual({ cache: none });
      expect((await plan({ unknown: web })).limits).toEqual({});
    });

    it('keeps the overrides of an installation and leaves installations without limits alone', async () => {
      expect((await plan(undefined, { cache: none })).limits).toEqual({ cache: none });
      expect((await plan({ web: none }, { cache: none })).limits).toEqual({ cache: none });
      expect((await plan(undefined, null)).limits).toBeUndefined();

      // The first limits of an older installation do not switch on the suggestions of its other services.
      const web = { cpus: 1, memoryBytes: null, pids: null };

      expect((await plan({ web }, null)).limits).toEqual({ web, cache: none });
    });

    it('refuses limits Docker would refuse', async () => {
      await expect(plan({ web: { cpus: null, memoryBytes: 1024, pids: null } })).rejects.toMatchObject({
        response: { issues: [{ key: 'limits.web' }] },
      });
    });
  });

  it('uses DNS Manager grants and checks they are writable', async () => {
    const bindings = await build({ http: { web: { kind: 'dns', grantId: 'grant-1', recordName: 'shop' } } });

    expect(bindings.http['web']).toEqual({
      enabled: true,
      kind: 'dns',
      fqdn: 'shop.acme.spirde.com',
      grantId: 'grant-1',
      recordName: 'shop',
    });
    expect(await issuesOf({ http: { web: { kind: 'dns', grantId: 'grant-ro' } } })).toEqual(['http.web']);
    expect(await issuesOf({ http: { web: { kind: 'dns', grantId: 'grant-1', recordName: 'a b' } } })).toEqual([
      'http.web',
    ]);
    expect(await issuesOf({ http: { web: { kind: 'custom', fqdn: 'x`) || Host(`evil' } } })).toEqual(['http.web']);
  });

  it('refuses reserved, taken and invalid host ports and unknown modes', async () => {
    installations['findByItem'].mockResolvedValue([
      {
        id: 'other',
        name: 'other',
        bindings: {
          ports: { p: { mode: 'public', hostPort: 18080, address: '' } },
          http: {},
          dependencies: {},
          networks: [],
        },
      },
    ]);

    expect(await issuesOf({ ports: { api: { mode: 'public' } } })).toEqual(['ports.api']);
    expect(await issuesOf({ ports: { api: { mode: 'public', hostPort: 443 } } })).toEqual(['ports.api']);
    expect(await issuesOf({ ports: { api: { mode: 'public', hostPort: 70000 } } })).toEqual(['ports.api']);
    expect(await issuesOf({ ports: { api: { mode: 'address', hostPort: 19000, address: 'nope' } } })).toEqual([
      'ports.api',
    ]);
    expect(await issuesOf({ ports: { api: { mode: 'everywhere' } } })).toEqual(['ports.api']);
  });

  it('keeps the numbers of a port range and separates TCP and UDP', async () => {
    const manifest = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: phone
version: 1.0.0
appVersion: "1"
ports:
  - { name: sip, service: web, target: 5060 }
  - { name: sip-udp, service: web, target: 5060, protocol: udp }
  - { name: media, service: web, target: 10000, protocol: udp, count: 100 }
`);
    const request = {
      ports: { sip: { mode: 'public' }, 'sip-udp': { mode: 'public' }, media: { mode: 'public', hostPort: 20000 } },
    };
    const plan = () => planner.buildBindings(manifest, request as never, service as never, actor);
    const used = (port: object) => [{ id: 'other', name: 'other', bindings: { ports: { p: port } } }];

    expect((await plan()).ports).toEqual({
      sip: { mode: 'public', hostPort: 5060, address: '', protocol: 'tcp', count: 1 },
      'sip-udp': { mode: 'public', hostPort: 5060, address: '', protocol: 'udp', count: 1 },
      media: { mode: 'public', hostPort: 10000, address: '', protocol: 'udp', count: 100 },
    });

    installations.findByItem.mockResolvedValue(
      used({ mode: 'public', hostPort: 10099, address: '', protocol: 'tcp' }) as never,
    );
    await expect(plan()).resolves.toBeDefined();
    installations.findByItem.mockResolvedValue(
      used({ mode: 'public', hostPort: 10099, address: '', protocol: 'udp' }) as never,
    );
    await expect(plan()).rejects.toBeInstanceOf(BadRequestException);
    // Installations from before this change have no protocol: both are taken.
    installations.findByItem.mockResolvedValue(used({ mode: 'public', hostPort: 5060, address: '' }) as never);
    await expect(plan()).rejects.toBeInstanceOf(BadRequestException);

    // Ports of other add-ons on the server (e.g. a link of Interconnect).
    installations.findByItem.mockResolvedValue([]);
    portClaims.register('interconnect', {
      listPortClaims: async () => [{ protocol: 'udp', from: 10099, to: 10099, label: 'Interconnect' }],
    });
    await expect(plan()).rejects.toMatchObject({
      response: { issues: [{ key: 'ports.media', message: 'host port 10000-10099 is used by Interconnect' }] },
    });
  });

  it('binds ports only to addresses of the server; public ones only when the port is offered publicly', async () => {
    const privateOnly = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: db
version: 1.0.0
appVersion: "1"
ports:
  - { name: sql, service: db, target: 5432, hostPort: 15432, modes: [private, localhost, address], default: private }
`);
    const issues = async (manifest: typeof MANIFEST, address: string) => {
      try {
        await planner.buildBindings(
          manifest,
          { ports: { [manifest.ports[0]!.name]: { mode: 'address', hostPort: 19000, address } } },
          service as never,
          actor,
        );

        return [];
      } catch (error) {
        return ((error as BadRequestException).getResponse() as { issues: Array<{ message: string }> }).issues.map(
          (issue) => issue.message,
        );
      }
    };

    expect(await issues(privateOnly, '10.0.0.2')).toEqual([]);
    expect(await issues(privateOnly, '10.200.0.1')).toEqual([]);
    expect(await issues(privateOnly, '203.0.113.7')).toEqual([
      '203.0.113.7 is a public address; this port is not offered publicly',
    ]);
    expect(await issues(MANIFEST, '203.0.113.7')).toEqual([]);
    expect(await issues(MANIFEST, '10.9.9.9')).toEqual(['10.9.9.9 is not an address of the server']);

    hostOptions.load.mockResolvedValue({ addresses: null, networks: null });
    expect((await issues(MANIFEST, '10.0.0.2'))[0]).toContain('could not be read');
  });

  it('keeps an address and networks the installation already uses without reading the server', async () => {
    const current = {
      installationId: 'inst-1',
      bindings: {
        ports: { api: { mode: 'address' as const, hostPort: 19000, address: '10.5.5.5' } },
        http: {},
        dependencies: {},
        networks: ['gone-net'],
      },
    };
    const bindings = await planner.buildBindings(MANIFEST, {}, service as never, actor, current);

    expect(bindings.ports['api']).toMatchObject({ mode: 'address', hostPort: 19000, address: '10.5.5.5' });
    expect(bindings.networks).toEqual(['gone-net']);
    expect(hostOptions.load).not.toHaveBeenCalled();
  });

  it('joins only existing user networks of the server', async () => {
    expect(await issuesOf({ networks: ['shared-net'] })).toEqual([]);
    expect(await issuesOf({ networks: ['shared-net', 'nope'] })).toEqual(['networks']);
  });

  it('leases random addresses only for store installations, after the request is valid, and releases unused ones', async () => {
    const leases: Array<{ id: string; hostname: string; dnsZoneId: string | null; dnsRecordRef: string | null }> = [];
    const hostnames = {
      leaseLabel: jest.fn(async () => {
        const lease = {
          id: `lease-${leases.length + 1}`,
          hostname: `calm-otter-${leases.length + 1}a2b3`,
          dnsZoneId: null,
          dnsRecordRef: null,
        };

        leases.push(lease);

        return lease.hostname;
      }),
      listLeases: jest.fn(async () => [...leases]),
      releaseLease: jest.fn(
        async (id: string) =>
          void leases.splice(
            leases.findIndex((lease) => lease.id === id),
            1,
          ),
      ),
      recordLeaseDns: jest.fn(),
    };
    const leasedDns = {
      fqdnOf: jest.fn(async (label: string) => `${label}.spirde.com`),
      publish: jest.fn(async (label: string) => ({
        fqdn: `${label}.spirde.com`,
        dnsZoneId: 'zone-1',
        dnsRecordRef: 'rec-1',
      })),
      unpublish: jest.fn(),
    };
    const withLeases = new AppStorePlannerService(
      installations as never,
      access as never,
      hostOptions as never,
      portClaims,
      dnsApi as never,
      hostnames as never,
      leasedDns as never,
    );
    const random = { http: { web: { enabled: true, kind: 'random' as const } } };

    // Preview (advanced mode) leases nothing.
    await expect(withLeases.buildBindings(MANIFEST, random, service as never, actor)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // An invalid request leases nothing either.
    await expect(
      withLeases.buildBindings(
        MANIFEST,
        { ...random, ports: { api: { mode: 'everywhere' } } } as never,
        service as never,
        actor,
        undefined,
        'app',
        { leaseFor: 'inst-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hostnames.leaseLabel).not.toHaveBeenCalled();

    const bindings = await withLeases.buildBindings(MANIFEST, random, service as never, actor, undefined, 'app', {
      leaseFor: 'inst-1',
    });

    expect(bindings.http['web']).toEqual({ enabled: true, kind: 'random', fqdn: 'calm-otter-1a2b3.spirde.com' });
    expect(hostnames.leaseLabel).toHaveBeenCalledWith('item-1', { module: 'application-store', ref: 'inst-1' });

    // A change keeps the leased address.
    const again = await withLeases.buildBindings(
      MANIFEST,
      random,
      service as never,
      actor,
      { installationId: 'inst-1', bindings },
      'app',
      { leaseFor: 'inst-1' },
    );

    expect(again.http['web']?.fqdn).toBe('calm-otter-1a2b3.spirde.com');
    expect(hostnames.leaseLabel).toHaveBeenCalledTimes(1);

    await withLeases.publishLeases('item-1', 'inst-1', ['calm-otter-1a2b3.spirde.com'], '203.0.113.5');
    expect(hostnames.recordLeaseDns).toHaveBeenCalledWith('lease-1', 'zone-1', 'rec-1');

    expect(await withLeases.releaseLeases('item-1', 'inst-1', ['calm-otter-1a2b3.spirde.com'])).toEqual([]);
    expect(await withLeases.releaseLeases('item-1', 'inst-1')).toEqual(['calm-otter-1a2b3.spirde.com']);
    expect(leases).toEqual([]);
  });

  it('allows the service hostname once per service', async () => {
    installations['findByItem'].mockResolvedValue([
      {
        id: 'other',
        name: 'blog',
        bindings: {
          ports: {},
          http: { web: { enabled: true, kind: 'service', fqdn: 'abc.spirde.com' } },
          dependencies: {},
          networks: [],
        },
      },
    ]);

    // Without a choice the planner falls back to the DNS Manager, which needs a grant.
    expect(await issuesOf({})).toEqual(['http.web']);
    expect(await issuesOf({ http: { web: { kind: 'service' } } })).toEqual(['http.web']);
  });

  it('lets two applications that share a name from before change, and nobody new join them', async () => {
    const http = (fqdn: string, kind = 'custom') => ({ web: { enabled: true, kind, fqdn } });
    const change = (former: object | undefined, requested: object) =>
      planner.buildBindings(
        MANIFEST,
        { http: requested } as never,
        service as never,
        actor,
        former && {
          installationId: 'inst-1',
          bindings: { ports: {}, http: former, dependencies: {}, networks: [] } as never,
        },
      );

    for (const [kind, name] of [
      ['custom', 'shop.example.org'],
      ['service', 'abc.spirde.com'],
    ]) {
      const same = http(name, kind);

      installations['findByItem'].mockResolvedValue([
        { id: 'inst-2', name: 'other', bindings: { ports: {}, http: same, dependencies: {}, networks: [] } },
      ]);

      await expect(change(same, same)).resolves.toMatchObject({ http: same });
      await expect(change(undefined, same)).rejects.toBeInstanceOf(BadRequestException);
      await expect(change(http('own.example.org'), same)).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('accepts only matching, running installations as dependencies', async () => {
    installations['findByItem'].mockResolvedValue([
      {
        id: 'cache-1',
        app: 'valkey',
        version: '1.2.0',
        status: 'running',
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      },
      {
        id: 'pg-1',
        app: 'postgres',
        version: '1.0.0',
        status: 'running',
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      },
      {
        id: 'old-1',
        app: 'valkey',
        version: '0.9.0',
        status: 'running',
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      },
    ]);

    expect(
      (await build({ dependencies: { cache: { mode: 'app', installationId: 'cache-1' } } })).dependencies['cache'],
    ).toEqual({
      mode: 'app',
      installationId: 'cache-1',
    });
    expect(await issuesOf({ dependencies: { cache: { mode: 'app', installationId: 'pg-1' } } })).toEqual([
      'dependencies.cache',
    ]);
    expect(await issuesOf({ dependencies: { cache: { mode: 'app', installationId: 'old-1' } } })).toEqual([
      'dependencies.cache',
    ]);
  });

  it('plans values, outputs and the owned compose file', async () => {
    const bindings = await build({});
    const planned = await planner.plan({
      installation: { id: 'inst-1', name: 'shop', project: 'as-shop', role: 'app' },
      manifest: MANIFEST,
      composeYaml: COMPOSE,
      bindings,
      userValues: {},
      service: service as never,
      owner: planner.owner('inst-1'),
    });

    expect(planned.values['SECRET']).toMatch(/^[0-9a-f]{24}$/);
    expect(planned.values['URL']).toBe('https://abc.spirde.com');
    expect(planned.composeYaml).toContain('io.decabill.owner: application-store');
    expect(planned.composeYaml).not.toContain(planned.values['SECRET']);
    expect(planned.env).toContain(`SECRET='${planned.values['SECRET']}'`);
  });

  it('creates uniform random strings of the requested charset', () => {
    expect(secureRandomString(64, 'hex')).toMatch(/^[0-9a-f]{64}$/);
    expect(secureRandomString(40, 'safe')).not.toMatch(/['"$\\\s]/);
    expect(new Set(Array.from({ length: 20 }, () => secureRandomString(16, 'alnum'))).size).toBe(20);
  });
});
