import type { AppLimitOverrides, PortBinding } from '@forepath/decabill/shared/util-app-store';

import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';

/** How an installation publishes its ports, HTTP endpoints and dependencies (no secrets). */
export interface AppInstallationBindings {
  ports: Record<string, PortBinding>;
  http: Record<
    string,
    {
      enabled: boolean;
      /**
       * `service`: the service's own hostname; `random`: a generated label leased in the hostname zone (record by the
       * platform); `dns`: a DNS Manager record; `custom`: a name the customer manages.
       */
      kind: 'service' | 'random' | 'dns' | 'custom';
      fqdn: string;
      grantId?: string;
      recordName?: string;
    }
  >;
  dependencies: Record<string, { mode: 'bundled' | 'app'; installationId?: string }>;
  networks: string[];
  /** Resource limits that differ from the template's suggestions; missing: installed before limits existed, has none. */
  limits?: AppLimitOverrides;
}

/** Installation on a server. */
export type AppStoreServerInstallation = AppStoreInstallationEntity & {
  subscriptionId: string;
  subscriptionItemId: string;
};

/** Installation in a swarm. */
export type AppStoreSwarmInstallation = AppStoreInstallationEntity & { swarmId: string };

/** Server of a swarm in the role of the web entry. */
export interface WebEntryServer {
  subscriptionId: string;
  itemId: string;
}

/**
 * `gateway`: of a former entry server, or of an application that goes. `records`: DNS records of a server that is
 * deleted; random addresses stay with the application. `names`: records and random addresses of an application that is
 * gone. `network`: the one between the application and its gateway.
 */
export type WebCleanupKind = 'gateway' | 'records' | 'names' | 'network';
