/** What the store uses of the platform and of other add-ons, without servers. */
import { randomUUID } from 'node:crypto';

import type { CustomerEventEmailDetails } from '@forepath/decabill/backend/util-contributor-host';
import { NotFoundException } from '@nestjs/common';

import { gatewayStatesScript } from '../utils/swarms/app-store-swarm-gateway.utils';

import { REPOSITORY, type Server, SWARM } from './store-servers.testing';
import type { StoreWorld } from './store-world.testing';

/** The names of an email as the store wrote them down. */
function toMail({ context }: CustomerEventEmailDetails): Record<string, unknown> {
  const { appTitle, installationName, serviceName, operationText, hasProblem, inSwarm } = context;

  return {
    appTitle,
    installationName,
    serviceName,
    operation: hasProblem ? 'status' : String(operationText).split('.').at(-1),
    inSwarm: inSwarm === true,
  };
}

/** Services and subscriptions of the platform, and its events. */
export function storePlatform(
  world: StoreWorld,
): Record<'services' | 'subscriptions' | 'subscriptionAddons' | 'hostEvents', object> {
  const items = world.servers;
  const withSubscription = (ids: readonly string[]): object[] =>
    items.filter(({ item }) => ids.includes(item.id)).map(({ item }) => item);
  const itemsRepository = {
    findByIdsWithSubscription: async (ids: readonly string[]) => withSubscription(ids),
    findByIdAndSubscriptionId: async (id: string) => withSubscription([id])[0] ?? null,
    findLiveProvisionedWithActiveModule: async () => [],
  };
  const subscriptions = {
    findByIdOrThrow: async (id: string) => {
      const server = items.find(({ item }) => item.subscriptionId === id);

      if (!server) throw new NotFoundException();

      return server.item.subscription;
    },
  };
  const subscriptionAddons = {
    findActiveBySubscriptionId: async (id: string) =>
      (items.find(({ item }) => item.subscriptionId === id)?.modules ?? []).map((moduleKey) => ({
        status: 'active',
        addon: { implementationType: 'module', moduleKey },
      })),
  };
  const hostEvents = {
    publish: (type: string, data: Record<string, unknown>, _user?: string, email?: CustomerEventEmailDetails) => {
      world.events.push({ type, data });

      if (email) world.mails.push(toMail(email));
    },
    resolve: async (type: string, { installationId }: Record<string, unknown>) =>
      void world.resolved.push(`${type}:${installationId}`),
  };

  return { services: itemsRepository, subscriptions, subscriptionAddons, hostEvents };
}

/** Templates of the world. */
export function storeCatalog(world: StoreWorld): object {
  const catalog = {
    listApps: async () =>
      [...new Set([...world.templates.values()].map(({ app }) => app as string))].map((app) => appOf(app)),
    getApp: async (_repository: string, app: string) => appOf(app),
    requireVersion: async (_repository: string, app: string, version: string) => {
      const row = world.templates.get(`${app}@${version}`);

      if (!row) throw new NotFoundException('Version not found');

      return row;
    },
  };
  const appOf = (app: string): object => {
    const versions = [...world.templates.values()].filter((row) => row['app'] === app);
    const manifest = versions.at(-1)?.['manifest'] as { version: string } | undefined;

    if (!manifest) throw new NotFoundException('Application not found');

    return {
      repositoryId: REPOSITORY,
      repositoryName: 'official',
      name: app,
      role: versions.at(-1)?.['role'],
      title: { en: app },
      latestVersion: manifest.version,
      versions: versions.map(({ version }) => ({ version, appVersion: '1' })),
    };
  };

  return catalog;
}

/** DNS records and random addresses. */
export function storeNames(world: StoreWorld): Record<'dns' | 'hostnames' | 'leasedDns', object> {
  const dns = {
    overview: async (subscriptionId: string) => ({
      grants: (world.grants[subscriptionId] ?? []).map((grant) => ({
        ...grant,
        zone: { kind: 'customer', status: 'active' },
      })),
    }),
    listOwnedRecords: async (subscriptionId: string) =>
      world.records.filter((r) => r.subscriptionId === subscriptionId),
    removeOwnedRecords: async (subscriptionId: string, owner: { ref: string }) => {
      // As the add-on: it goes on and only says how many it removed.
      if (world.dnsBroken) return 0;

      const before = world.records.length;

      world.records = world.records.filter((r) => r.subscriptionId !== subscriptionId || r.ownerRef !== owner.ref);

      return before - world.records.length;
    },
    ensureOwnedRecord: async (
      subscriptionId: string,
      _item: string,
      owner: { ref: string },
      record: { grantId: string; name: string; content: string },
    ) => {
      const root = world.grants[subscriptionId]?.find(({ id }) => id === record.grantId)?.root;

      if (!root) throw new Error('The domain is not available');

      const name = record.name === '@' ? root : `${record.name}.${root}`;

      world.records = world.records.filter((r) => r.name !== name);
      world.records.push({ subscriptionId, ownerRef: owner.ref, name, content: record.content });
    },
  };
  const hostnames = {
    leaseLabel: async (itemId: string, { ref }: { ref: string }) => {
      const hostname = `calm-fox-${world.leases.length + 1}`;

      world.leases.push({ id: randomUUID(), itemId, ref, hostname, dnsZoneId: null, dnsRecordRef: null });

      return hostname;
    },
    listLeases: async (itemId: string, { ref }: { ref: string }) =>
      world.leases.filter((lease) => lease.itemId === itemId && lease.ref === ref),
    recordLeaseDns: async (id: string, dnsZoneId: string | null, dnsRecordRef: string | null) =>
      void Object.assign(world.leases.find((lease) => lease.id === id) as object, { dnsZoneId, dnsRecordRef }),
    moveLease: async (id: string, itemId: string) =>
      void Object.assign(world.leases.find((lease) => lease.id === id) as object, { itemId }),
    releaseLease: async (id: string) => void (world.leases = world.leases.filter((lease) => lease.id !== id)),
  };
  const leasedDns = {
    fqdnOf: async (label: string) => `${label}.apps.example`,
    publish: async (label: string, ip: string) => ({ dnsZoneId: 'zone', dnsRecordRef: `${label}=${ip}` }),
    unpublish: async () => undefined,
    defaultBaseDomain: () => 'spirde.com',
  };

  return { dns, hostnames, leasedDns };
}

/** Docker on the servers. */
export function storeContainers(world: StoreWorld): Record<'hosts' | 'projects' | 'swarms', object> {
  const items = world.servers;
  const hosts = {
    inBackground: <T>(work: () => T): T => work(),
    getTarget: async (subscriptionId: string, itemId: string) => {
      const server = items.find(({ item }) => item.id === itemId);

      if (!server?.reachable) throw new Error('The server does not answer');

      return { subscriptionId, itemId, item: server.item };
    },
    exec: async ({ itemId }: { itemId: string }, script: string) => {
      const server = items.find(({ item }) => item.id === itemId) as Server;
      const gateways = [...server.projects].filter(([name]) => name.startsWith('decabill-web-'));

      return {
        code: 0,
        stdout:
          script === gatewayStatesScript(SWARM)
            ? gateways.map(([, { owner, state }]) => `${owner}|${state}|""`).join('\n')
            : '',
        stderr: '',
      };
    },
  };
  const projects = {
    deployOwned: async (
      { itemId }: { itemId: string },
      owner: { ref: string },
      { name, composeYaml }: { name: string; composeYaml: string },
    ) => {
      const { projects } = items.find(({ item }) => item.id === itemId) as Server;

      projects.set(name, {
        composeYaml,
        owner: owner.ref,
        state: 'running',
        deploys: (projects.get(name)?.deploys ?? 0) + 1,
      });
    },
    listOwned: async (itemId: string) =>
      [...(items.find(({ item }) => item.id === itemId) as Server).projects]
        .filter(([, { foreign }]) => !foreign)
        .map(([name, { owner }]) => ({ name, ownerRef: owner })),
    removeOwned: async ({ itemId }: { itemId: string }, _owner: unknown, name: string) =>
      void (items.find(({ item }) => item.id === itemId) as Server).projects.delete(name),
  };

  return { hosts, projects, swarms: world.swarms };
}
