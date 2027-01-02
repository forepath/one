import type { SwarmInfo } from '@decabill/container-manager-api';
import type { ServiceRecord, SubscriptionRecord } from '@forepath/decabill/backend/util-contributor-host';

import type { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';

import type { AppStoreSwarmBlocker } from './application-store.types';

/** Who calls: the owning customer (`userId`) or an admin; `actorUserId` is recorded. */
export interface AppStoreActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

export interface AppStoreServiceContext {
  subscription: SubscriptionRecord;
  item: ServiceRecord;
  ownerUserId: string;
  asAdmin: boolean;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean; containerManager: boolean };
}

export interface SwarmServer {
  item: ServiceRecord;
  /** The service is active and its server exists. */
  live: boolean;
  modules: ReadonlySet<string>;
}

export interface AppStoreSwarmContext {
  swarm: SwarmInfo;
  asAdmin: boolean;
  /** Why applications cannot be installed or changed; removing them is always possible. */
  blocker: AppStoreSwarmBlocker | null;
  /** Servers of the swarm and its entry servers, by service. */
  servers: ReadonlyMap<string, SwarmServer>;
  entry: AppStoreWebEntryEntity | null;
}
