import { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import { AppStoreWebCleanupEntity } from '../entities/app-store-web-cleanup.entity';
import { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';

export type WebCleanup = Pick<AppStoreWebCleanupEntity, 'swarmId' | 'installationId' | 'kind'> &
  Partial<Pick<AppStoreWebCleanupEntity, 'subscriptionId' | 'itemId'>>;

/**
 * `busy`: another change of the application is open. `name_taken`: an installation has the name. `hostname_taken`: an
 * application of the server has the host name. `entry_changed`: the web addresses lead to other servers meanwhile.
 */
export type SwarmChangeConflictReason = 'busy' | 'name_taken' | 'hostname_taken' | 'entry_changed';

export type NewSwarmOperation = Pick<
  AppStoreOperationEntity,
  'kind' | 'params' | 'progress' | 'actorUserId' | 'asAdmin'
>;

/** Host names of an application on the server its visitors arrive at. */
export interface ClaimedNames {
  itemId: string;
  fqdns: string[];
}

/** An operation as it is saved. */
export type SwarmOperationRow = NewSwarmOperation & {
  swarmId: string;
  installationId: string;
  subscriptionItemId: null;
  status: 'queued';
  tenantId: string;
};

export interface SwarmChange {
  swarmId: string;
  installationId: string;
  /** A new installation. */
  create?: Partial<AppStoreInstallationEntity>;
  /** What changes in an existing one. */
  patch?: Partial<AppStoreInstallationEntity>;
  operation: NewSwarmOperation;
  /** The waiting operation it takes the place of. */
  replaces?: string | null;
  /** Generation of the web entry everything was checked with; null: there was none. Left out: it does not matter. */
  entryGeneration?: number | null;
  names?: ClaimedNames | null;
}

export interface SwarmEntryMove {
  swarmId: string;
  /** Generation that was read; null: there was no entry. */
  generation: number | null;
  entry: Pick<AppStoreWebEntryEntity, 'userId' | 'mode' | 'servers' | 'asAdmin' | 'gatewayKey' | 'follow'>;
  apps: Array<{
    installationId: string;
    bindings: AppStoreInstallationEntity['bindings'];
    /** Secrets an update has generated already. */
    values?: Record<string, string>;
    names: ClaimedNames | null;
    /** Waited and starts again with the new server. */
    restart: (NewSwarmOperation & { replaces: string }) | null;
  }>;
  cleanups: WebCleanup[];
}
