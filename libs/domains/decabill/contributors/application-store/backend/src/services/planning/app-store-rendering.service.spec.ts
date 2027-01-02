/**
 * What customers run must not change by accident: compose files, environment files, gateways, scripts and the check of
 * the signed index are compared with the hashes of what earlier releases rendered.
 */
import { createHash } from 'node:crypto';

import { type HostPreparation, parseManifest } from '@forepath/decabill/shared/util-app-store';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import {
  COMPOSE_AVAILABLE_SCRIPT,
  HOST_ADDRESSES_SCRIPT,
  LISTENING_PORTS_SCRIPT,
} from '../../constants/app-store-host.constants';
import { KNOWN_HOSTS_GITHUB } from '../../constants/app-store-sources.constants';
import { customer, gatewayOf, REPOSITORY, SWARM } from '../../testing/store-servers.testing';
import { setupStore } from '../../testing/store-setup.testing';
import { StoreWorld } from '../../testing/store-world.testing';
import {
  hostPreparationScript,
  networksExistScript,
  projectStatusScript,
  updateStepScript,
} from '../../utils/app-store-host.utils';
import { parseTrustedKeys, sha256Hex, verifyIndexSignature } from '../../utils/app-store-signature.utils';
import { gatewayStatesScript } from '../../utils/swarms/app-store-swarm-gateway.utils';

jest.mock('node:crypto', () => {
  const actual = jest.requireActual<typeof import('node:crypto')>('node:crypto');
  let ids = 0;
  let digits = 0;

  return {
    ...actual,
    randomUUID: () => `00000000-0000-4000-9000-${String((ids += 1)).padStart(12, '0')}`,
    randomInt: (max: number) => (digits += 7) % max,
    // The key of the gateways.
    randomBytes: (size: number) => Buffer.alloc(size, 7),
  };
});

const hashOf = (value: unknown): string =>
  createHash('sha256')
    .update(typeof value === 'string' ? value : JSON.stringify(value))
    .digest('hex');
const SHOP = `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: 1.0.0
appVersion: "1.0"
targets: [server, swarm]
env:
  - { key: SECRET, secret: true, generate: { length: 32, charset: hex } }
  - { key: TOKEN, secret: true, generate: { length: 20, charset: safe } }
  - { key: GREETING }
  - { key: URL, value: "\${http.web.url}" }
  - { key: CACHE, value: "redis://\${dep.cache.HOST}:6379" }
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080, modes: [private, localhost, public], default: localhost }
  - { name: media, service: web, target: 20000, protocol: udp, count: 10, modes: [private, public], default: public }
http:
  - { name: web, service: web, port: 8080, hostname: optional }
dependencies:
  - name: cache
    app: valkey
    version: ">=1.0.0"
    bundled: { services: [cache] }
    provides:
      HOST: { bundled: "\${host.cache}", app: "\${app.outputs.HOST}" }
outputs:
  - { key: URL, value: "\${http.web.url}" }
  - { key: SECRET, value: "\${env.SECRET}", secret: true }
networks: { attachExternal: true }
`;
const SHOP_COMPOSE = `services:
  web:
    image: ghcr.io/acme/shop:1.0
    environment: { SECRET: "\${SECRET}", TOKEN: "\${TOKEN}", GREETING: "\${GREETING}", URL: "\${URL}", CACHE: "\${CACHE}" }
    volumes: ["data:/data"]
    deploy: { resources: { limits: { memory: 256M, pids: 200 } } }
  cache:
    image: valkey/valkey:9.0.6
volumes:
  data: {}
`;
const INGRESS = `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: traefik
version: 1.0.0
appVersion: "3.8.3"
ports:
  - { name: http, service: traefik, target: 80, hostPort: 80, modes: [public], default: public }
  - { name: https, service: traefik, target: 443, hostPort: 443, modes: [public], default: public }
env:
  - { key: ACME_EMAIL, value: "\${platform.acmeEmail}" }
`;
const INGRESS_COMPOSE = `services:
  traefik:
    image: traefik:v3.8.3
    command: ["--providers.docker=true", "--certificatesresolvers.le.acme.email=\${ACME_EMAIL}"]
    volumes: ["acme:/acme", "/var/run/docker.sock:/var/run/docker.sock:ro"]
volumes:
  acme: {}
`;
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA6ACiIiV+1JUemRTk0A3inua9zzxgZmA/Pshc3LzWwc0=
-----END PUBLIC KEY-----`;
const INDEX = 'apiVersion: apps.decabill.io/v1\nkind: RepositoryIndex\napps: []\n';
const SIGNATURE = 'uDbSgeO5U43NRKAssr27kzibbmzYw65GIhj6WAYLD2Kj5yK5qWYCKcxxHo0/PVJ7FpitQoN5luPt+LvGfj7RAA==';

describe('what the Application Store renders', () => {
  let world: StoreWorld;
  let store: ReturnType<typeof setupStore>;
  const ACME = process.env['LETS_ENCRYPT_EMAIL'];

  beforeEach(() => {
    process.env['LETS_ENCRYPT_EMAIL'] = 'acme@example.com';
    world = new StoreWorld();
    store = setupStore(world);
  });

  afterEach(() => {
    jest.useRealTimers();

    if (ACME === undefined) delete process.env['LETS_ENCRYPT_EMAIL'];
    else process.env['LETS_ENCRYPT_EMAIL'] = ACME;
  });

  const plan = async (
    template: { manifest: string; compose: string },
    request: object,
    extra: { role?: 'app' | 'ingress'; detached?: boolean; values?: Record<string, string>; kept?: object } = {},
  ) => {
    const { role = 'app', detached = false, values = {}, kept } = extra;
    const { item } = world.server('calm-otter', ['application-store', 'container-manager', 'network-manager']);
    const manifest = parseManifest(template.manifest);
    const service = {
      subscription: item.subscription,
      item,
      ownerUserId: 'user-1',
      asAdmin: false,
      modules: { dnsManager: false, networkManager: true, interconnect: false, containerManager: true },
    } as never;
    const installation = { id: '00000000-0000-4000-8000-000000000001', name: 'one', project: 'as-one', role };
    const bindings = await store.planner.buildBindings(manifest, request, service, customer, undefined, role, {
      composeYaml: template.compose,
    });
    const planned = await store.planner.plan({
      installation,
      manifest,
      composeYaml: template.compose,
      bindings,
      userValues: values,
      previous: (kept ?? null) as Record<string, string> | null,
      service,
      owner: detached ? null : store.planner.owner(installation.id),
    });

    return {
      compose: hashOf(planned.composeYaml),
      env: hashOf(planned.env),
      rest: hashOf([bindings, planned.values, planned.outputs]),
    };
  };
  const shop = { manifest: SHOP, compose: SHOP_COMPOSE };

  it('keeps the files of an application with web address, ports, limits and bundled services', async () => {
    expect(
      await plan(
        shop,
        {
          ports: { api: { mode: 'public' } },
          limits: { web: { cpus: 0.5, memoryBytes: 512 * 1024 * 1024, pids: null } },
        },
        { values: { GREETING: 'say "$HOME" #1' } },
      ),
    ).toMatchInlineSnapshot(`
      {
        "compose": "6f5d9cc664e0fa8f184341753698a858b4972bf791942a205eeaff2b0198311d",
        "env": "2c4a3ca39a2d1518b10fd16c17a3c339d04f3024fc2cc9c68bc08e5c6c1f107a",
        "rest": "4ca358837bba50a91de2e87b302b187927d7f4751eb6d5fac4bca72aef98774d",
      }
    `);
  });

  it('keeps the files of an update with the secrets it has', async () => {
    expect(
      await plan(
        shop,
        { http: { web: { kind: 'custom', fqdn: 'shop.example.com' } } },
        { kept: { SECRET: 'a'.repeat(32), TOKEN: 'b'.repeat(20) }, values: { GREETING: 'hi' } },
      ),
    ).toMatchInlineSnapshot(`
      {
        "compose": "412604d8b47c8530b85bfb5b5f01d2a3fe25b2e69601a7bb19cae6f81c8cee0d",
        "env": "567ba470ef3b47f2fd8c885910381c16e5fdd5d5edc5352525a7e639f5bc87fd",
        "rest": "8e7e5ffb7e067ad555f38480d615618e3e8afbadd559d388d809bb0a00a1ec48",
      }
    `);
  });

  it('keeps the files of a detached project', async () => {
    expect(
      await plan(
        shop,
        { http: { web: { kind: 'custom', fqdn: 'own.example.com' } } },
        { detached: true, values: { GREETING: 'hi' } },
      ),
    ).toMatchInlineSnapshot(`
      {
        "compose": "c9fbc9e7db4e1971a6bdd71e33e8486b986af66da4b301931b41f440550b279a",
        "env": "3936e1d61d3dfbf5129e0f7a820e511a4b0365c39e398bec7fef4ddc53e054e1",
        "rest": "ed20b9f9bf3e6afbc5869fbc1d619a338db3734d04d16dde3a92ed0dcaf1495e",
      }
    `);
  });

  it('keeps the files of the shared ingress', async () => {
    expect(await plan({ manifest: INGRESS, compose: INGRESS_COMPOSE }, {}, { role: 'ingress' })).toMatchInlineSnapshot(`
      {
        "compose": "d546b66c208ae0963ea658460350f159049cd19d85a98d7cbc86430c50f9622e",
        "env": "fb05a36b9095b07372cc71e8ed96e8f32b06071e322d3491e6ba85a956fe51ed",
        "rest": "03eb56f8063174e7d5f8ae658a37a4eb4e7400bc11cda73965a28f53522f9cf0",
      }
    `);
  });

  it('keeps the stack and the gateway of an application in a swarm', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'], now: new Date('2026-12-31T12:00:00Z') });

    const tenant = <R>(work: () => Promise<R>) => runWithTenantId('default', work);
    const entry = world.server('a');

    world.swarm([entry, world.server('b', ['container-manager'])]);
    world.template(SHOP, SHOP_COMPOSE);
    jest.spyOn(store.swarmRunner, 'kick').mockImplementation(() => undefined);
    await tenant(() =>
      store.installations.create({
        name: 'ingress',
        role: 'ingress',
        subscriptionId: entry.item.subscriptionId,
        subscriptionItemId: entry.item.id,
        status: 'running',
        composeYaml: INGRESS_COMPOSE,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      } as never),
    );
    await tenant(() =>
      store.service.setWebEntry(SWARM, { mode: 'single', servers: [entry.item.id] } as never, customer),
    );

    const { id } = await tenant(() =>
      store.service.create(
        SWARM,
        {
          repositoryId: REPOSITORY,
          app: 'shop',
          version: '1.0.0',
          name: 'one',
          values: { GREETING: 'hi' },
          bindings: { http: { web: { kind: 'custom', fqdn: 'shop.example.com' } } },
        } as never,
        customer,
      ),
    );

    for (let index = 0; index < 8; index += 1) {
      jest.setSystemTime(Date.now() + 11_000);
      await tenant(() => store.swarmRunner.advanceAll());
    }

    const [stack] = [...world.swarms.stacks.values()];

    expect(world.installationRows.get(id)?.status).toBe('running');
    expect({
      compose: hashOf(stack.composeYaml),
      env: hashOf(stack.env),
      gateway: hashOf(gatewayOf(entry, id)?.composeYaml ?? ''),
      events: hashOf(world.events),
    }).toMatchInlineSnapshot(`
      {
        "compose": "add329036bb6fd37a77cb3efdcc069fa8e955f8e8f9400a8a4ffc4752f0dd7a0",
        "env": "39d605db11e273a209bd5a7747975c555688e6d9260817bd5aadd820f9d9e1e2",
        "events": "8852961acd69d887c4166938a171d0cddc8aee85f2d7d6203d69d9efc16dc91f",
        "gateway": "0b95547f32cdc8a87d528bc72136d688274bcf4086c926c0f3573af2ae8505bb",
      }
    `);
  });

  it('keeps the scripts that run on servers', () => {
    const preparations: HostPreparation[] = ['vm-max-map-count', 'gvisor'];

    expect(
      hashOf([
        ...preparations.map(hostPreparationScript),
        LISTENING_PORTS_SCRIPT,
        HOST_ADDRESSES_SCRIPT,
        COMPOSE_AVAILABLE_SCRIPT,
        networksExistScript(['one', "it's"]),
        projectStatusScript('as-one'),
        updateStepScript('as-one', '/opt/as-one', 'web', ['migrate', "--name=it's"]),
        gatewayStatesScript(SWARM),
        KNOWN_HOSTS_GITHUB,
      ]),
    ).toMatchInlineSnapshot(`"57a5a86a6c3d62e9d86ac5722ee8763b16c80e20f6e9e0c8d6876185537f358a"`);
  });

  it('accepts the signature of an index only for exactly these bytes', () => {
    const { keys } = parseTrustedKeys(PUBLIC_KEY);
    const verify = (index: string) => verifyIndexSignature(Buffer.from(index), SIGNATURE, keys);

    expect(verify(INDEX)).toBe('92b03e4ad6079b6c78e69b0f1499ef5331359d3bd806fb9ecdcf5cfeae3eb737');
    expect(verify(`${INDEX}\n`)).toBeNull();
    expect(sha256Hex(INDEX)).toBe(hashOf(INDEX));
  });
});
