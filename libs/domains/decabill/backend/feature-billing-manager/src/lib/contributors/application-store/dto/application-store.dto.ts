import type {
  AppLimitOverrides,
  AppServiceLimits,
  AppServiceSuggestion,
  LintIssue,
  LocalizedTextValue,
  PortBinding,
  PortMode,
  TemplateTarget,
} from '@forepath/decabill/shared/util-app-store';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { MAX_SWARM_STACK_VOLUMES } from '../../container-manager/constants/container-swarm-volumes.constants';
import type { SwarmState } from '../../container-manager/constants/container-swarm.constants';
import {
  SwarmStackVolumeChoiceDto,
  type SwarmStackVolumeDto,
} from '../../container-manager/dto/container-swarm-volume.dto';
import {
  APP_STORE_WEB_ENTRY_MODES,
  type AppInstallationStatus,
  type AppInstallationStatusCode,
  type AppOperationKind,
  type AppOperationStatus,
  type AppStoreEntryProblem,
  type AppStoreSwarmBlocker,
  type AppStoreWebEntryMode,
} from '../constants/application-store.constants';

// ---- Requests ----

/**
 * Port, HTTP, dependency and network choices of an install or a settings change (validated in depth by the
 * service against the template).
 */
export class AppInstallationBindingsDto {
  /** `{ <port>: { mode, hostPort?, address? } }`. */
  @IsOptional()
  @IsObject()
  ports?: Record<string, { mode?: PortMode; hostPort?: number | null; address?: string | null }>;

  /** `{ <endpoint>: { enabled?, kind, grantId?, recordName?, fqdn? } }`. */
  @IsOptional()
  @IsObject()
  http?: Record<
    string,
    {
      enabled?: boolean;
      kind?: 'service' | 'random' | 'dns' | 'custom';
      grantId?: string;
      recordName?: string;
      fqdn?: string;
    }
  >;

  /** `{ <dependency>: { mode, installationId? } }`. */
  @IsOptional()
  @IsObject()
  dependencies?: Record<string, { mode?: 'bundled' | 'app'; installationId?: string }>;

  /** Existing Docker networks to join. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/, { each: true })
  networks?: string[];

  /**
   * `{ <service>: { cpus, memoryBytes, pids } }`, null: no limit. Left out: the suggestions of the template (new
   * installation) or no change.
   */
  @IsOptional()
  @IsObject()
  limits?: Record<string, Partial<AppServiceLimits>>;
}

export class AppInstallationCreateDto extends AppInstallationBindingsDto {
  @IsUUID('4')
  repositoryId!: string;

  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/)
  app!: string;

  @IsString()
  @MaxLength(64)
  version!: string;

  /** Installation name (unique per service; the compose project is `as-<name>`). Generated when left out. */
  @IsOptional()
  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/)
  name?: string;

  /** Customer values (`.env` entries of the template). */
  @IsOptional()
  @IsObject()
  values?: Record<string, string>;

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => SwarmStackVolumeChoiceDto)
  volumes?: SwarmStackVolumeChoiceDto[];
}

export class AppInstallationChangeDto extends AppInstallationBindingsDto {
  @IsOptional()
  @IsObject()
  values?: Record<string, string>;

  /** Generated values to create anew. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^[A-Z][A-Z0-9_]{0,63}$/, { each: true })
  regenerate?: string[];

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => SwarmStackVolumeChoiceDto)
  volumes?: SwarmStackVolumeChoiceDto[];
}

export class AppInstallationUpdateDto {
  @IsString()
  @MaxLength(64)
  version!: string;

  /** Swarms: choices for volumes with local data. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SWARM_STACK_VOLUMES)
  @ValidateNested({ each: true })
  @Type(() => SwarmStackVolumeChoiceDto)
  volumes?: SwarmStackVolumeChoiceDto[];
}

export class AppInstallationRemoveDto {
  /** Delete the volumes (data) as well. */
  @IsOptional()
  @IsBoolean()
  deleteData?: boolean;

  /** Installation name, typed to confirm deleting data. */
  @IsOptional()
  @IsString()
  @MaxLength(41)
  confirm?: string;
}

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

export class AppStoreRepositoryCreateDto {
  @IsString()
  @Matches(/^[a-z][a-z0-9-]{0,63}$/)
  name!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(512)
  url!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/)
  ref!: string;

  /** Ed25519 public keys (PEM). */
  @IsString()
  @MaxLength(8192)
  publicKeys!: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** List the repository's apps publicly (`GET /contributor/addon/application-store/public-apps`). */
  @IsOptional()
  @IsBoolean()
  publicListing?: boolean;

  /** App names listed publicly; null: all of them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/, { each: true })
  publicApps?: string[] | null;
}

export class AppStoreRepositoryChangeDto {
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(512)
  url?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/)
  ref?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8192)
  publicKeys?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** List the repository's apps publicly (`GET /contributor/addon/application-store/public-apps`). */
  @IsOptional()
  @IsBoolean()
  publicListing?: boolean;

  /** App names listed publicly; null: all of them. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9-]{0,40}$/, { each: true })
  publicApps?: string[] | null;
}

export class AppStoreListQueryDto {
  @IsOptional()
  @IsIn(['en', 'de'])
  locale?: 'en' | 'de';
}

// ---- Responses ----

export interface AppStoreVersionSummaryDto {
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  /** Where it runs. */
  targets: TemplateTarget[];
  deprecated: string | null;
}

export interface AppStoreAppDto {
  repositoryId: string;
  repositoryName: string;
  /** From the default repository (trusted, Decabill's official templates). */
  official: boolean;
  name: string;
  title: LocalizedTextValue;
  summary: LocalizedTextValue;
  categories: string[];
  license: string;
  homepage: string | null;
  source: string | null;
  publisher: string | null;
  role: 'app' | 'ingress';
  deprecated: string | null;
  hasIcon: boolean;
  /** Newest installable stable version (else newest installable). */
  latestVersion: string | null;
  /** Where the latest version runs. */
  targets: TemplateTarget[];
  versions: AppStoreVersionSummaryDto[];
}

/** Safe subset of an app for websites (`GET /contributor/addon/application-store/public-apps`): no repository, source or version details. */
export interface PublicApplicationDto {
  name: string;
  title: LocalizedTextValue;
  summary: LocalizedTextValue;
  categories: string[];
  license: string;
  homepage: string | null;
  /** Upstream version of the newest installable template. */
  appVersion: string;
  /** Where it runs: on a single server, in a swarm. */
  targets: TemplateTarget[];
  /** SVG as `data:` URI; null without an icon. */
  icon: string | null;
  /** What the app needs at least; null when the template does not say. */
  minMemoryMb: number | null;
  minDiskGb: number | null;
}

export interface AppStoreEnvFieldDto {
  key: string;
  label: LocalizedTextValue | null;
  description: LocalizedTextValue | null;
  type: string;
  options: Array<{ value: string; label: LocalizedTextValue | null }>;
  required: boolean;
  secret: boolean;
  editable: 'always' | 'advanced' | 'never';
  generated: boolean;
  /** Static default without expressions (derived defaults are shown as "set automatically"). */
  defaultValue: string | null;
  derived: boolean;
  pattern: string | null;
  minLength: number | null;
  maxLength: number | null;
  when: { key: string; equals: string } | null;
}

export interface AppStoreTemplateDto {
  app: AppStoreAppDto;
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  targets: TemplateTarget[];
  readme: LocalizedTextValue | null;
  releaseNotes: LocalizedTextValue | null;
  requires: { modules: string[]; host: string[] };
  resources: { minMemoryMb?: number; minCpus?: number; minDiskGb?: number } | null;
  /** Suggested limits of every service. */
  limits: AppServiceSuggestion[];
  compatibleOsImages: string[] | null;
  env: AppStoreEnvFieldDto[];
  ports: Array<{
    name: string;
    service: string;
    target: number;
    protocol: 'tcp' | 'udp';
    label: LocalizedTextValue | null;
    description: LocalizedTextValue | null;
    modes: PortMode[];
    default: PortMode;
    hostPort: number | null;
    /** Consecutive ports from `target` on; a range keeps its numbers on the server. */
    count: number;
  }>;
  http: Array<{
    name: string;
    service: string;
    port: number;
    label: LocalizedTextValue | null;
    hostname: 'required' | 'optional';
  }>;
  dependencies: Array<{
    name: string;
    app: string;
    version: string | null;
    label: LocalizedTextValue | null;
    bundled: boolean;
    /** Services that are left out when an installed application is used instead. */
    bundledServices: string[];
    default: 'bundled' | 'app';
  }>;
  outputs: Array<{ key: string; label: LocalizedTextValue | null; secret: boolean }>;
  attachNetworks: boolean;
  updatesFrom: string | null;
  /** Admins only. */
  lint?: LintIssue[];
}

export interface AppInstallationDto {
  id: string;
  /** Null in a swarm. */
  subscriptionId: string | null;
  itemId: string | null;
  /** Name of the server; null in a swarm. */
  serverName: string | null;
  target: TemplateTarget;
  /**
   * `openVolumes`: volumes of the stack that wait for a decision. `uncheckedServers`: names of servers that do not
   * answer and therefore could not be searched for their data.
   */
  swarm: {
    id: string;
    name: string | null;
    stackId: string | null;
    openVolumes: number;
    uncheckedServers: string[];
  } | null;
  repositoryId: string | null;
  repositoryName: string;
  app: string;
  title: LocalizedTextValue | null;
  version: string;
  appVersion: string;
  name: string;
  project: string;
  role: 'app' | 'ingress';
  status: AppInstallationStatus;
  statusMessage: string | null;
  /** Reason for translations (swarms). */
  statusCode: AppInstallationStatusCode | null;
  takedownReason: string | null;
  /** Newer installable version the installation may update to. */
  updateAvailable: string | null;
  runningCount: number;
  containerCount: number;
  bindings: {
    ports: Record<string, PortBinding>;
    http: Record<
      string,
      {
        enabled: boolean;
        kind: 'service' | 'random' | 'dns' | 'custom';
        fqdn: string;
        grantId?: string;
        recordName?: string;
      }
    >;
    dependencies: Record<string, { mode: 'bundled' | 'app'; installationId?: string }>;
    networks: string[];
    /** Limits that differ from the suggestions of the version; missing: the application has none. */
    limits?: AppLimitOverrides;
  };
  /** Customer-entered values (secrets masked unless revealed). */
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  pendingOperation: {
    id: string;
    kind: AppOperationKind;
    status: AppOperationStatus;
    /** Swarms: only waits for its containers. A change, another entry server or the removal can take its place. */
    settling?: boolean;
  } | null;
  lastDeployedAt: string | null;
  createdAt: string;
}

export interface AppOperationDto {
  id: string;
  kind: AppOperationKind;
  status: AppOperationStatus;
  params: Record<string, unknown>;
  error: string | null;
  /** `replaced`: a newer change took its place while it was waiting. */
  errorCode: AppInstallationStatusCode | 'replaced' | null;
  log: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

/** What installations of a service can bind to (`GET .../application-store/host-options`). */
export interface AppStoreHostOptionsDto {
  /** Addresses of the server (Network Manager), private and Interconnect first; null when they could not be read. */
  addresses: Array<{
    address: string;
    family: 'ipv4' | 'ipv6';
    interface: string;
    kind: 'interconnect' | 'private' | 'public';
  }> | null;
  /** Existing Docker networks applications can join (no Docker or add-on networks); null when they could not be read. */
  networks: Array<{ name: string; driver: string; scope: string; internal: boolean; project: string | null }> | null;
  /** What the server has and what its containers may use already; null when it could not be read. */
  resources: { cpus: number; memoryBytes: number; limitedMemoryBytes: number } | null;
  /** Free installation name for the form (`adjective-noun`, not reserved). */
  suggestedName: string;
}

export interface AppStoreServiceOverviewDto {
  installations: AppInstallationDto[];
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
  /** Hostname of the service (`hostname.zone`). */
  serviceFqdn: string | null;
  /** The service's own hostname is used by this installation (one per service). */
  serviceHostnameUsedBy: string | null;
  /** DNS Manager domains of the service the caller can add records to (hostname picker). */
  /** Writable DNS Manager domains: subdomains of platform zones and the customer's own zones. */
  dnsGrants: Array<{ id: string; root: string; zoneKind: 'platform' | 'customer'; zoneStatus: string }>;
  /** Random web addresses can be leased (a hostname zone is usable and the server has a public IPv4 address). */
  randomHostnames: boolean;
  limits: { maxInstallations: number };
}

export interface AppStoreServiceTargetDto {
  subscriptionId: string;
  itemId: string;
  label: string;
  osImage: string | null;
  compatible: boolean;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
}

// ---- Swarms ----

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
  volumes: SwarmStackVolumeDto[];
}

export type AppStoreEntryNameReason = 'name_in_use' | 'domain_missing' | 'no_hostname' | 'no_address' | 'needs_entry';

export interface AppInstallationPreviewDto {
  project: string;
  composeYaml: string;
  env: string;
  /** Origin for a detached Container Manager project (`application-store:<app>@<version>`). */
  origin: string;
  warnings: string[];
}

export interface AppStoreRepositoryDto {
  id: string;
  name: string;
  url: string;
  ref: string;
  publicKeys: string;
  /** Keys come from the settings (default repository with keys configured there). */
  keysFromSettings: boolean;
  trusted: boolean;
  isDefault: boolean;
  enabled: boolean;
  publicListing: boolean;
  publicApps: string[] | null;
  /** Names of every app (not ingress) of the repository, to pick the public ones from. */
  appNames: string[];
  status: string;
  error: string | null;
  resolvedCommit: string | null;
  keyFingerprint: string | null;
  transport: string | null;
  generatedAt: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  apps: number;
  versions: number;
  installable: number;
}

/** `GET .../application-store/installations` (admin): optional customer filter (owner of the installations). */
export class AppInstallationAdminQueryDto {
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}
