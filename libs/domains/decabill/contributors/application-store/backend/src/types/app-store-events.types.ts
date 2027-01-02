import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';

/** Webhook / in-app events of the Application Store (ids, names, versions and statuses only). */
export type AppInstallationEventType =
  | 'app_installation.installed'
  | 'app_installation.updated'
  | 'app_installation.uninstalled'
  | 'app_installation.failed'
  | 'app_installation.taken_down';

export type AppStoreEventType = AppInstallationEventType | 'app_repository.synced' | 'app_repository.sync_failed';

export interface AppInstallationEventExtra {
  previousVersion?: string | null;
  operation?: string;
  errorMessage?: string | null;
  reason?: string | null;
}

export interface AppInstallationEventData extends AppInstallationEventExtra {
  installationId: string;
  /** Null in a swarm. */
  subscriptionId: string | null;
  itemId: string | null;
  /** Set in a swarm. */
  swarmId?: string;
  app: string;
  name: string;
  version: string;
}

/** What did not work. */
export interface AppInstallationFailure {
  /** What did not complete; `status`: an application that ran has a problem. */
  operation: string;
  errorMessage: string | null;
}

/** Whom the email about a failure names besides the application. */
export interface AppInstallationFailureEmail {
  swarmName?: string;
  /** Applications that failed together with it. */
  others?: readonly AppStoreInstallationEntity[];
}

/** Names for the email about a failure. */
export interface AppInstallationFailureNames {
  appTitle: string;
  /** Several ones separated by commas, when they have a problem together. */
  installationName: string;
  /** Name of the swarm for applications in one. */
  serviceName: string;
  operation: string;
  inSwarm: boolean;
}
