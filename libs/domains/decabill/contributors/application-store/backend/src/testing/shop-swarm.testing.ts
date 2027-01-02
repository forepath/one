import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import type { AppInstallationDto } from '../dto/app-installation.dto';
import type { AppStoreSwarmOverviewDto } from '../dto/app-store-swarm.dto';
import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';

import { customer, gatewayOf, REPOSITORY, type Server, type ServerProject, SWARM } from './store-servers.testing';
import { setupStore, type StoreSetup } from './store-setup.testing';
import { StoreWorld } from './store-world.testing';

export const manifest = (version: string, more = '', name = 'shop'): string => `apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: ${name}
version: ${version}
appVersion: "${version}"
targets: [server, swarm]
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: GREETING }
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080, modes: [localhost, public], default: localhost }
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
    - { name: dump, phase: before, service: web, command: [dump, --all] }
    - { name: migrate, phase: after, service: web, command: [migrate] }
`;
export const INGRESS = 'services:\n  traefik:\n    image: traefik:v3.8.3\n';

export const tenant = <R>(work: () => Promise<R>): Promise<R> => runWithTenantId('default', work);
export const refused = (code: string, more: object = {}): object => ({
  response: expect.objectContaining({ code, ...more }),
});

/** What the specs of one installed shop use. */
export interface ShopSwarm {
  world: StoreWorld;
  /** The server with the store. */
  entry: Server;
  other: Server;
  t: StoreSetup;
  install: (extra?: object) => Promise<AppInstallationDto>;
  run: (times?: number) => Promise<void>;
  row: (name?: string) => AppStoreInstallationEntity | undefined;
  lastOperation: () => AppStoreOperationEntity | undefined;
  choose: (server: Server | null) => Promise<AppStoreSwarmOverviewDto>;
  ingressOn: (server: Server) => Promise<AppStoreInstallationEntity>;
  gateway: (server: Server, name?: string) => ServerProject | undefined;
}

/** A swarm of two servers; the first one has the store. The shop is offered in two versions. */
export function shopSwarm(): ShopSwarm {
  const world = new StoreWorld();
  const entry = world.server('a');
  const other = world.server('b', ['container-manager']);

  world.swarm([entry, other]);
  world.template(manifest('1.0.0'), compose('1'));
  world.template(manifest('1.1.0', STEPS), compose('2'));

  const t = setupStore(world);

  jest.spyOn(t.swarmRunner, 'kick').mockImplementation(() => undefined);

  const install: ShopSwarm['install'] = (extra = {}) =>
    tenant(() =>
      t.service.create(
        SWARM,
        { repositoryId: REPOSITORY, app: 'shop', version: '1.0.0', name: 'one', ...extra } as never,
        customer,
      ),
    );
  /** The job runs every few seconds. */
  const run = async (times = 8): Promise<void> => {
    for (let i = 0; i < times; i += 1) {
      jest.setSystemTime(Date.now() + 11_000);
      await tenant(() => t.swarmRunner.advanceAll());
    }
  };
  const row: ShopSwarm['row'] = (name = 'one') => [...world.installationRows.values()].find((app) => app.name === name);
  const lastOperation: ShopSwarm['lastOperation'] = () => [...world.operationRows.values()].at(-1);
  const choose: ShopSwarm['choose'] = (server) =>
    tenant(() =>
      t.service.setWebEntry(SWARM, { mode: 'single', servers: server ? [server.item.id] : [] } as never, customer),
    );
  const ingressOn: ShopSwarm['ingressOn'] = (server) =>
    tenant(() =>
      t.installations.create({
        name: 'ingress',
        role: 'ingress',
        subscriptionId: server.item.subscriptionId,
        subscriptionItemId: server.item.id,
        status: 'running',
        composeYaml: INGRESS,
        bindings: { ports: {}, http: {}, dependencies: {}, networks: [] },
      } as never),
    );
  const gateway: ShopSwarm['gateway'] = (server, name = 'one') => gatewayOf(server, row(name)?.id);

  return { world, entry, other, t, install, run, row, lastOperation, choose, ingressOn, gateway };
}
