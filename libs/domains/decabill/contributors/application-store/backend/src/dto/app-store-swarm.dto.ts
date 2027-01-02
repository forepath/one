import type { SwarmStackVolume, SwarmState } from '@decabill/container-manager-api';
import { ArrayMaxSize, IsArray, IsIn, IsUUID } from 'class-validator';

import { APP_STORE_WEB_ENTRY_MODES } from '../constants/application-store.constants';
import type {
  AppStoreEntryProblem,
  AppStoreSwarmBlocker,
  AppStoreWebEntryMode,
} from '../types/application-store.types';

import type { AppInstallationDto } from './app-installation.dto';
import type { AppStoreServiceOverviewDto } from './app-store-service.dto';

/** Servers that receive the web addresses of a swarm; `single` takes at most one. */
export class AppStoreWebEntryUpdateDto {
  @IsIn(APP_STORE_WEB_ENTRY_MODES)
  mode!: AppStoreWebEntryMode;

  /** Services of the servers; empty: none. */
  @IsArray()
  @ArrayMaxSize(1)
  @IsUUID('4', { each: true })
  servers!: string[];
}

export interface AppStoreSwarmTargetDto {
  swarmId: string;
  name: string;
  state: SwarmState;
  /** Applications can be installed; those of a swarm that has not started yet follow when it does. */
  available: boolean;
  blocker: AppStoreSwarmBlocker | null;
  /** The template runs in swarms (true without a template in the request). */
  compatible: boolean;
  /** It has a server that receives web addresses. */
  webEntry: boolean;
}

export interface AppStoreWebEntryDto {
  mode: AppStoreWebEntryMode;
  servers: Array<{
    itemId: string;
    subscriptionId: string;
    name: string;
    publicIpv4: string | null;
    state: 'ready' | 'pending' | 'problem';
    problem: AppStoreEntryProblem | null;
    error: string | null;
  }>;
  /** Web addresses that lead to the entry server. */
  hostnames: Array<{
    installationId: string;
    installationName: string;
    endpoint: string;
    kind: 'service' | 'random' | 'dns' | 'custom';
    fqdn: string;
  }>;
}

export interface AppStoreSwarmOverviewDto {
  swarm: { id: string; name: string; state: SwarmState; started: boolean; sharedNetwork: string };
  installations: AppInstallationDto[];
  /** Null: applications can be installed and changed. Removing them is always possible. */
  blocker: AppStoreSwarmBlocker | null;
  /** DNS: of the entry server; the others: on every server of the swarm. */
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
  webEntry: AppStoreWebEntryDto;
  entryOptions: Array<{
    subscriptionId: string;
    itemId: string;
    name: string;
    problem: AppStoreEntryProblem | null;
  }>;
  /** Host name of the entry server, and the application that uses it. */
  serviceFqdn: string | null;
  serviceHostnameUsedBy: string | null;
  dnsGrants: AppStoreServiceOverviewDto['dnsGrants'];
  randomHostnames: boolean;
  suggestedName: string;
  limits: { maxInstallations: number };
}

export interface AppStoreSwarmPreviewDto {
  name: string;
  project: string;
  /** Stack without an owner, for the stack editor of the Containers add-on. */
  composeYaml: string;
  env: string;
  origin: string;
  warnings: string[];
  /** Local data of the installation itself, and what has to be decided about it. */
  volumes: SwarmStackVolume[];
}

export type AppStoreEntryNameReason = 'name_in_use' | 'domain_missing' | 'no_hostname' | 'no_address' | 'needs_entry';
