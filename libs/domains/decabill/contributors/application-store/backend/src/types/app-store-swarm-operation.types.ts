import type { SwarmServiceRuntime, OwnedStackInfo } from '@decabill/container-manager-api';
import type { WebRoute } from '@forepath/decabill/shared/util-app-store';

import type { AppVolumeChoiceDto } from '../dto/app-volume-choice.dto';
import { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';

import type { AppStoreSwarmContext } from './app-store-access.types';
import type { AppInstallationBindings, AppStoreSwarmInstallation } from './app-store-installation.types';
import type { AppInstallationStatusCode } from './application-store.types';

/**
 * Steps of an operation in a swarm. The Containers add-on deploys stacks in the background, so an operation is
 * continued again and again until Docker is done, by any process of the platform.
 */
export type SwarmOperationPhase =
  /** Nothing was changed in the swarm yet. */
  | 'prepare'
  /** The stack is saved; Docker gets it. */
  | 'deploying'
  /** Docker has it; its services start. */
  | 'settling'
  /** It runs; update steps and web addresses. */
  | 'finishing'
  /** The previous version comes back. */
  | 'rolling_back'
  /** The stack goes. */
  | 'removing'
  /** The stack is gone; data, records, entry. */
  | 'cleaning';

export interface SwarmOperationProgress {
  phase?: SwarmOperationPhase;
  /** Start of the phase. */
  since?: string;
  /** Revision of the stack that is waited for. */
  revision?: number;
  /** Running tasks as they were last seen, and since when they are the same. */
  tasks?: string;
  tasksSince?: string;
  /** Containers that end with an error while the services start. */
  crashes?: SwarmCrashWatch;
  /** Containers that ran before the change. */
  before?: string[];
  /** Services run, as far as they will. */
  settled?: boolean;
  /** Names of the steps of an update that are done. */
  steps?: string[];
  /** Revision the stack had before the operation saved it; 0: there was none. */
  base?: number;
  /** Web addresses are taken off the entry server. */
  unrouted?: boolean;
  /** Why the previous version comes back, or why nobody waits for the services any longer. */
  failure?: string;
  /** Answers of the customer about volumes. */
  volumes?: AppVolumeChoiceDto[];
  /** Bindings of the new version of an update. */
  bindings?: AppInstallationBindings;
  /** Data to delete. */
  volumeIds?: string[];
}

/** What an operation rolls out. */
export interface SwarmOperationPlan {
  version: string;
  appVersion: string;
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  composeYaml: string;
  envFile: string;
  routes: WebRoute[];
}

export interface SwarmAppHealth {
  running: number;
  wanted: number;
  /** Every service runs, one-time services have completed, Docker replaces nothing. */
  healthy: boolean;
  /** Identifies the running containers: a service that starts over and over has others every time. */
  tasks: string;
  /** Services that do not run, with their last error. */
  missing: Array<{ service: string; error: string | null }>;
}

/** What was seen of a service since its change was handed over to Docker. */
export interface ServiceWatch {
  /** Containers that ended with an error, the first and the last of them. */
  failures: number;
  first?: string;
  last?: string;
  /** Its running containers, and since when they are the same. */
  tasks: string;
  since: string;
}

export interface SwarmCrashWatch {
  /** Failed containers Docker still remembers; they are counted once. */
  known: string[];
  services: Record<string, ServiceWatch>;
}

export interface SwarmAppStatus {
  status: 'running' | 'degraded' | 'stopped';
  statusCode: AppInstallationStatusCode | null;
  statusMessage: string | null;
}

export type AppStoreSwarmOperation = AppStoreOperationEntity & { swarmId: string };

/** `again`: look soon; `wait`: something else has to happen first; `done`: the operation is finished. */
export type SwarmOperationOutcome = 'again' | 'wait' | 'done';

export interface SwarmOperationFollower {
  until: number;
  /** Something new was queued since the last look. */
  kicked: boolean;
}

/** What is known about a swarm at one moment. */
export interface SwarmFacts {
  runtime: Map<string, SwarmServiceRuntime[]>;
  stacks: Map<string, OwnedStackInfo>;
  entry: AppStoreWebEntryEntity | null;
}

export interface SwarmOperationWork {
  operation: AppStoreSwarmOperation;
  installation: AppStoreSwarmInstallation;
  context: AppStoreSwarmContext;
  log: string[];
}
