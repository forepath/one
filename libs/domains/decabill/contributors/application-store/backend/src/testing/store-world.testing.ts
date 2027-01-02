import { randomUUID } from 'node:crypto';

import type { SwarmInfo } from '@decabill/container-manager-api';
import { lintTemplateVersion, parseManifest } from '@forepath/decabill/shared/util-app-store';

import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';
import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';

import { FakeSwarms } from './fake-swarms.testing';
import { REPOSITORY, type Server, SWARM, USER } from './store-servers.testing';

/** Applications in swarms over tables, servers and a swarm that only exist in memory. */
export class StoreWorld {
  servers: Server[] = [];
  swarms = new FakeSwarms();
  installationRows = new Map<string, AppStoreInstallationEntity>();
  operationRows = new Map<string, AppStoreOperationEntity>();
  entryRows = new Map<string, AppStoreWebEntryEntity>();
  cleanupRows = new Map<string, AppStoreWebCleanupEntity>();
  /** Host name on a server, and the installation that has it. */
  names = new Map<string, string>();
  /** The DNS provider refuses everything. */
  dnsBroken = false;
  templates = new Map<string, Record<string, unknown>>();
  leases: Array<Record<string, unknown> & { id: string; itemId: string; ref: string; hostname: string }> = [];
  records: Array<{ subscriptionId: string; ownerRef: string; name: string; content: string }> = [];
  grants: Record<string, Array<{ id: string; root: string; writable: boolean }>> = {};
  events: Array<{ type: string; data: Record<string, unknown> }> = [];
  mails: Array<Record<string, unknown>> = [];
  /** Keys of notifications that are no current problem any more. */
  resolved: string[] = [];

  /** Everything the store asked for: rows, servers, the swarm, DNS. */
  calls = 0;
  /** The process is killed at this call, before or after it did its work. */
  killAt: { call: number; done: boolean } | null = null;
  dead = false;

  /** A process that was killed does nothing any more, not even in its error handling. */
  guarded<T extends object>(target: T): T {
    return new Proxy(target, {
      get: (object, key) => {
        const value = Reflect.get(object, key) as unknown;

        // These only say how the work runs, or what the settings are.
        if (typeof value !== 'function' || key === 'inBackground' || key === 'defaultBaseDomain') return value;

        return async (...args: unknown[]) => {
          if (this.dead) throw new Error('killed');

          this.calls += 1;

          if (this.calls !== this.killAt?.call) return await value.apply(object, args);

          if (this.killAt.done) await value.apply(object, args);

          this.dead = true;
          throw new Error('killed');
        };
      },
    });
  }

  server(name: string, modules = ['application-store', 'container-manager']): Server {
    const id = randomUUID();
    const subscriptionId = randomUUID();
    const server: Server = {
      item: {
        id,
        subscriptionId,
        hostname: name,
        dnsZoneId: null,
        displayName: null,
        provisioningStatus: 'active',
        providerReference: '1',
        suspendedAt: null,
        serverInfoSnapshot: { publicIp: `203.0.113.${this.servers.length + 1}` },
        configSnapshot: { osImage: 'ubuntu-24.04' },
        subscription: { id: subscriptionId, userId: USER, status: 'active', number: `SUB-${this.servers.length + 1}` },
      },
      modules,
      reachable: true,
      projects: new Map(),
    };

    this.servers.push(server);

    return server;
  }

  swarm(servers: readonly Server[], extra: Partial<SwarmInfo> = {}): SwarmInfo {
    const info: SwarmInfo = {
      id: SWARM,
      userId: USER,
      name: 'shop',
      state: 'active',
      started: true,
      sharedNetwork: 'decabill',
      nodes: servers.map(({ item }) => ({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        name: item.hostname,
        availability: 'active',
        state: 'ready',
        joined: true,
      })),
      ...extra,
    };

    this.swarms.infos.set(info.id, info);

    return info;
  }

  template(
    manifestYaml: string,
    composeYaml: string,
    composeSwarmYaml: string | null = null,
    role: 'app' | 'ingress' = 'app',
  ): void {
    const manifest = parseManifest(manifestYaml);
    const problems = lintTemplateVersion(composeYaml, manifest, {
      trusted: true,
      license: 'MIT',
      role,
      ...(composeSwarmYaml ? { composeSwarmYaml } : {}),
    } as never).filter(({ severity }) => severity === 'error');

    if (problems.length > 0) throw new Error(JSON.stringify(problems));

    this.templates.set(`${manifest.name}@${manifest.version}`, {
      repositoryId: REPOSITORY,
      app: manifest.name,
      version: manifest.version,
      installable: true,
      manifest,
      composeYaml,
      composeSwarmYaml,
      role,
    });
  }
}
