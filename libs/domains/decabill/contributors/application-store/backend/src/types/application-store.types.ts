import {
  APP_INSTALLATION_STATUSES,
  APP_OPERATION_KINDS,
  APP_OPERATION_STATUSES,
  APP_INSTALLATION_STATUS_CODES,
  APP_STORE_WEB_ENTRY_MODES,
  APP_REPOSITORY_STATUSES,
} from '../constants/application-store.constants';

export type AppInstallationStatus = (typeof APP_INSTALLATION_STATUSES)[number];

export type AppInstallationStatusCode = (typeof APP_INSTALLATION_STATUS_CODES)[number];

export type AppOperationKind = (typeof APP_OPERATION_KINDS)[number];

export type AppOperationStatus = (typeof APP_OPERATION_STATUSES)[number];

export type AppStoreWebEntryMode = (typeof APP_STORE_WEB_ENTRY_MODES)[number];

export type AppStoreSwarmBlocker = 'store_missing' | 'suspended' | 'dissolving';

/** Why a server cannot take the web addresses of its swarm. */
export type AppStoreEntryProblem =
  | 'left_swarm'
  | 'server_gone'
  | 'store_missing'
  | 'suspended'
  | 'drained'
  /** It is switched off or not connected. */
  | 'unreachable'
  | 'no_address'
  | 'failed';

export type AppRepositoryStatus = (typeof APP_REPOSITORY_STATUSES)[number];
