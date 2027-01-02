import type { TemplateManifest } from '@forepath/decabill/shared/util-app-store';
import type { ValueContext, WebRoute } from '@forepath/decabill/shared/util-app-store';

import type { AppInstallationBindingsDto } from '../dto/app-installation-requests.dto';
import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';

import type { AppStoreActor, AppStoreServiceContext } from './app-store-access.types';
import type { AppStoreHostOptions } from './app-store-host-options.types';
import type { AppInstallationBindings, AppStoreSwarmInstallation } from './app-store-installation.types';

/** What a request asks for, everything it is checked with, and the result so far. */
export interface BindingsDraft {
  manifest: TemplateManifest;
  request: AppInstallationBindingsDto;
  service: AppStoreServiceContext | null;
  actor: AppStoreActor;
  /** The installation that is changed. */
  current?: { installationId: string; bindings: AppInstallationBindings };
  role: 'app' | 'ingress';
  /** Installation that random web addresses are leased for (left out: preview, nothing is leased). */
  leaseFor?: string;
  composeYaml: string;
  swarm?: SwarmScope;
  /** Installations in the same place. */
  others: readonly AppStoreInstallationEntity[];
  /** Installations whose web addresses lead to the same server. */
  webOthers: readonly AppStoreInstallationEntity[];
  modules: SwarmScope['modules'];
  /** Addresses and networks of the server, read once and only when they are needed. */
  host: () => Promise<AppStoreHostOptions>;
  bindings: AppInstallationBindings;
  issues: Array<{ key: string; message: string }>;
}

/** Swarm an installation goes into; its web addresses belong to the entry server (`service`, null without one). */
export interface SwarmScope {
  swarmId: string;
  /** The only network that is not its own that an application can join. */
  sharedNetwork: string;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
  installations: readonly AppStoreSwarmInstallation[];
}

export interface PlanInstallationInput {
  installation: Pick<AppStoreInstallationEntity, 'id' | 'name' | 'project' | 'role'>;
  manifest: TemplateManifest;
  composeYaml: string;
  bindings: AppInstallationBindings;
  userValues: Record<string, string>;
  previous?: Record<string, string> | null;
  regenerate?: string[];
  service: AppStoreServiceContext | null;
  /** Left out: an installation on the server `service`. */
  swarm?: SwarmScope;
  /** Null renders a detached project (advanced mode: no owner labels). */
  owner: { module: string; ref: string } | null;
}

export interface PlannedInstallation {
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  composeYaml: string;
  env: string;
  context: ValueContext;
  /** Web addresses of an installation in a swarm. */
  routes: WebRoute[];
}
