import { CONTAINER_MANAGER_API } from '@decabill/container-manager-api';
import { DNS_MANAGER_API } from '@decabill/dns-manager-api';
import {
  ADDON_MODULES,
  AUDIT_LOG,
  DNS_ZONES,
  EVENTS,
  HOSTNAME_LEASES,
  HOSTNAME_RECORDS,
  PORT_CLAIMS,
  SERVICES,
  SUBSCRIPTION_ADDONS,
  SUBSCRIPTIONS,
} from '@forepath/decabill/backend/util-contributor-host';

import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../repositories/app-store-swarm-changes.repository';
import { AppStoreWebCleanupsRepository } from '../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';
import { AppStoreCatalogService } from '../services/catalog/app-store-catalog.service';
import { AppStoreHostOptionsService } from '../services/planning/app-store-host-options.service';
import { AppStoreLeasesService } from '../services/planning/app-store-leases.service';
import { AppStorePlannerService } from '../services/planning/app-store-planner.service';
import { AppStoreInstallationsService } from '../services/servers/app-store-installations.service';
import { AppStoreOperationsService } from '../services/servers/app-store-operations.service';
import { AppStoreSwarmOperationsService } from '../services/swarm-operations/app-store-swarm-operations.service';
import { AppStoreSwarmStatusService } from '../services/swarm-operations/app-store-swarm-status.service';
import { AppStoreSwarmAccessService } from '../services/swarms/app-store-swarm-access.service';
import { AppStoreSwarmInstallationsService } from '../services/swarms/app-store-swarm-installations.service';
import { AppStoreSwarmQueriesService } from '../services/swarms/app-store-swarm-queries.service';
import { AppStoreWebEntryMovesService } from '../services/swarms/app-store-web-entry-moves.service';
import { AppStoreWebCleanupsService } from '../services/web-entry/app-store-web-cleanups.service';
import { AppStoreWebEntryService } from '../services/web-entry/app-store-web-entry.service';

import { storeCatalog, storeContainers, storeNames, storePlatform } from './store-host.testing';
import { type StoreRows, storeRows } from './store-rows.testing';
import { STORE_SERVICES } from './store-services.testing';
import type { StoreWorld } from './store-world.testing';
import { type Combined, together, wire } from './wire.testing';

/** The store over its rows. What belongs together is under one name. */
export interface StoreSetup extends StoreRows {
  service: Combined<
    readonly [AppStoreSwarmInstallationsService, AppStoreSwarmQueriesService, AppStoreWebEntryMovesService]
  >;
  swarmRunner: Combined<readonly [AppStoreSwarmOperationsService, AppStoreSwarmStatusService]>;
  webEntry: Combined<readonly [AppStoreWebEntryService, AppStoreWebCleanupsService]>;
  swarmAccess: AppStoreSwarmAccessService;
  planner: Combined<readonly [AppStorePlannerService, AppStoreLeasesService]>;
  common: AppStoreInstallationsService;
  runner: AppStoreOperationsService;
}

/**
 * The services of the store; the lab brings a Containers add-on that runs on real servers, or repositories with a
 * database.
 */
export function setupStore(
  world: StoreWorld,
  real: {
    containers?: { hosts: object; projects: object; swarms: object };
    rows?: Partial<Record<'installations' | 'operations' | 'changes' | 'cleanups' | 'entries', object>>;
  } = {},
): StoreSetup {
  const memory = storeRows(world);
  const rows = { ...memory, ...(real.rows as Partial<StoreRows>) };
  const platform = storePlatform(world);
  const containers = real.containers ?? storeContainers(world);
  const { dns, hostnames, leasedDns } = storeNames(world);
  const guarded = (value: object): object => world.guarded(value);
  const services = guarded(platform.services);
  const get = wire(STORE_SERVICES, [
    [AppStoreInstallationsRepository, guarded(rows.installations)],
    [AppStoreOperationsRepository, guarded(rows.operations)],
    [AppStoreSwarmChangesRepository, guarded(rows.changes)],
    [AppStoreWebCleanupsRepository, guarded(rows.cleanups)],
    [AppStoreWebEntriesRepository, guarded(rows.entries)],
    [AppStoreCatalogService, guarded(storeCatalog(world))],
    [AppStoreHostOptionsService, guarded({ load: async () => ({ addresses: [], networks: [] }) })],
    [SUBSCRIPTIONS, platform.subscriptions],
    [SERVICES, services],
    [SUBSCRIPTION_ADDONS, platform.subscriptionAddons],
    [ADDON_MODULES, { has: () => true }],
    [DNS_ZONES, { findByIds: async () => [], findById: async () => null }],
    [AUDIT_LOG, { log: async () => undefined }],
    [EVENTS, platform.hostEvents],
    [PORT_CLAIMS, guarded({ listClaimsOfOthers: async () => [] })],
    [HOSTNAME_LEASES, guarded(hostnames)],
    [HOSTNAME_RECORDS, guarded(leasedDns)],
    [DNS_MANAGER_API, guarded(dns)],
    [
      CONTAINER_MANAGER_API,
      {
        hosts: guarded(containers.hosts),
        projects: guarded(containers.projects),
        swarms: guarded(containers.swarms),
      },
    ],
  ]);
  const status = get(AppStoreSwarmStatusService);

  status.secondLookMs = 0;

  return {
    service: together(
      get(AppStoreSwarmInstallationsService),
      get(AppStoreSwarmQueriesService),
      get(AppStoreWebEntryMovesService),
    ),
    swarmRunner: together(get(AppStoreSwarmOperationsService), status),
    webEntry: together(get(AppStoreWebEntryService), get(AppStoreWebCleanupsService)),
    swarmAccess: get(AppStoreSwarmAccessService),
    planner: together(get(AppStorePlannerService), get(AppStoreLeasesService)),
    common: get(AppStoreInstallationsService),
    runner: get(AppStoreOperationsService),
    ...rows,
  };
}
