import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { customer, REPOSITORY, type Server, SWARM } from './store-servers.testing';
import { setupStore, type StoreSetup } from './store-setup.testing';
import { StoreWorld } from './store-world.testing';

export const manifest = (version: string, more = ''): string => `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: ${version}
appVersion: "${version}"
targets: [swarm]
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: GREETING }
http:
  - { name: web, service: web, port: 8080, hostname: optional }
${more}`;
export const compose = (tag: string): string => `services:
  web:
    image: acme/shop:${tag}
    environment: { SECRET: "\${SECRET}", GREETING: "\${GREETING}" }
`;
export const STEPS = `updates:
  steps:
    - { name: dump, phase: before, service: web, command: [dump] }
    - { name: check, phase: before, service: web, command: [check] }
    - { name: migrate, phase: after, service: web, command: [migrate] }
    - { name: tidy, phase: after, service: web, command: [tidy] }
`;
export const INGRESS = 'services:\n  traefik:\n    image: traefik:v3.8.3\n';
export const tenant = <R>(work: () => Promise<R>): Promise<R> => runWithTenantId('default', work);
export interface Stage {
  world: StoreWorld;
  t: StoreSetup;
  entry: Server;
  next: Server;
}

/** One application with a name of its own domain and a random one, running; `restart`: a new process over the same data. */
export async function stage(): Promise<Stage> {
  const world = new StoreWorld();
  const modules = ['application-store', 'container-manager', 'dns-manager'];
  const entry = world.server('a', modules);
  const next = world.server('b', modules);

  world.swarm([entry, next]);
  world.template(manifest('1.0.0'), compose('1'));
  world.template(manifest('1.1.0', STEPS), compose('2'));
  world.swarms.volumes = ['v1'];
  world.grants = {
    [entry.item.subscriptionId]: [{ id: 'g1', root: 'example.com', writable: true }],
    [next.item.subscriptionId]: [{ id: 'g2', root: 'example.com', writable: true }],
  };

  const s = { world, entry, next, t: restart(world) };

  for (const server of [entry, next]) {
    await tenant(() =>
      s.t.installations.create({
        name: 'ingress',
        role: 'ingress',
        subscriptionId: server.item.subscriptionId,
        subscriptionItemId: server.item.id,
        status: 'running',
        composeYaml: INGRESS,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      } as never),
    );
  }

  await choose(s, entry);

  return s;
}

/** The same data again, so that every run starts from the same point. */
export function copyOf({ world }: Stage): Stage {
  const { swarms, ...data } = world;
  const copy = Object.assign(new StoreWorld(), structuredClone(data));

  Object.assign(copy.swarms, structuredClone({ ...swarms }));

  const [entry, next] = copy.servers as [Server, Server];

  return { world: copy, entry, next, t: restart(copy) };
}

export function restart(world: StoreWorld): Stage['t'] {
  Object.assign(world, { calls: 0, killAt: null, dead: false });

  const t = setupStore(world);

  jest.spyOn(t.swarmRunner, 'kick').mockImplementation(() => undefined);

  return t;
}

export const choose = (
  { t }: Stage,
  server: Server,
): Promise<import('../dto/app-store-swarm.dto').AppStoreSwarmOverviewDto> =>
  tenant(() => t.service.setWebEntry(SWARM, { mode: 'single', servers: [server.item.id] } as never, customer));
export const install = (
  { t }: Stage,
  name = 'one',
  fqdn = 'shop',
): Promise<import('../dto/app-installation.dto').AppInstallationDto> =>
  tenant(() =>
    t.service.create(
      SWARM,
      {
        repositoryId: REPOSITORY,
        app: 'shop',
        version: '1.0.0',
        name,
        http: { web: { enabled: true, kind: 'dns', grantId: 'g1', recordName: fqdn } },
      } as never,
      customer,
    ),
  );
export const row = (
  { world }: Stage,
  name = 'one',
): import('../entities/app-store-installation.entity').AppStoreInstallationEntity | undefined =>
  [...world.installationRows.values()].find((app) => app.name === name);

/** The job, for some minutes. */
export async function run({ t }: Stage, times = 12): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    jest.setSystemTime(Date.now() + 65_000);
    await tenant(() => t.swarmRunner.reconcileTenant());
  }
}

/** Everything a customer would notice, without ids, times and random values. */
export function outcome(s: Stage): unknown {
  const { world } = s;
  const app = row(s);
  const secret = app?.values?.['SECRET'];
  const names: Array<[string | undefined, string]> = [
    [secret, 'SECRET'],
    [app?.id, 'ID'],
    [app?.id.replaceAll('-', ''), 'ID'],
    [app?.id.replaceAll('-', '').slice(0, 24), 'ID'],
    ...world.servers.flatMap(
      ({ item }): Array<[string, string]> => [
        [item.id, item.hostname],
        [item.subscriptionId, `${item.hostname}-subscription`],
      ],
    ),
  ];
  const facts = {
    app: app && [app.status, app.statusCode, app.version, app.previousVersion, app.webError, app.webServer?.itemId],
    routes: app?.routes.map(({ fqdn }) => fqdn),
    operations: [...world.operationRows.values()].map(({ kind, status, errorCode }) => [kind, status, errorCode]),
    planned: [...world.operationRows.values()].filter(({ planned }) => planned).length,
    stacks: [...world.swarms.stacks.values()].map(({ name, state, composeYaml, env }) => [
      name,
      state,
      composeYaml,
      env,
    ]),
    gateways: world.servers.map(({ projects }) => projects.size),
    networks: world.swarms.networks.size,
    records: world.records.map(({ subscriptionId, name, content }) => [subscriptionId, name, content]),
    names: [...world.names.keys()],
    cleanups: world.cleanupRows.size,
    follow: [...world.entryRows.values()].map(({ follow, state }) => [follow, state]),
    deleted: [...new Set(world.swarms.deleted)],
  };

  return JSON.parse(
    names.reduce((text, [value, name]) => (value ? text.split(value).join(name) : text), JSON.stringify(facts)),
  );
}
