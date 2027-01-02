import type { SwarmStackVolume, SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import type { SwarmState } from '@decabill/container-manager-api';
import type { ResourceLimits } from '@forepath/decabill/frontend/ui-server-resources';

/** Localized text of a template (`de` optional). */
export interface AppText {
  en: string;
  de?: string;
}

/** Where an application can run; missing in answers of older versions: single servers only. */
export type AppTarget = 'server' | 'swarm';
/** One server or one swarm: where an installation is, or shall go. */
export type AppStorePlace = { subscriptionId: string; itemId: string } | { swarmId: string };

export type PortMode = 'private' | 'localhost' | 'address' | 'public';
export type HostnameKind = 'service' | 'random' | 'dns' | 'custom';
export type AppInstallationStatus =
  | 'waiting'
  | 'queued'
  | 'installing'
  | 'running'
  | 'degraded'
  | 'stopped'
  | 'updating'
  | 'removing'
  | 'failed';
export type AppOperationKind = 'install' | 'update' | 'reconfigure' | 'redeploy' | 'uninstall';

export interface AppVersionSummary {
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  deprecated: string | null;
  targets?: AppTarget[];
}

export interface AppStoreApp {
  repositoryId: string;
  repositoryName: string;
  official: boolean;
  name: string;
  title: AppText;
  summary: AppText;
  categories: string[];
  license: string;
  homepage: string | null;
  source: string | null;
  publisher: string | null;
  role: 'app' | 'ingress';
  deprecated: string | null;
  hasIcon: boolean;
  latestVersion: string | null;
  /** Of the latest version. */
  targets?: AppTarget[];
  versions: AppVersionSummary[];
}

export interface AppEnvField {
  key: string;
  label: AppText | null;
  description: AppText | null;
  type: string;
  options: Array<{ value: string; label: AppText | null }>;
  required: boolean;
  secret: boolean;
  editable: 'always' | 'advanced' | 'never';
  generated: boolean;
  defaultValue: string | null;
  derived: boolean;
  pattern: string | null;
  minLength: number | null;
  maxLength: number | null;
  when: { key: string; equals: string } | null;
}

export interface AppTemplatePort {
  name: string;
  service: string;
  target: number;
  protocol: 'tcp' | 'udp';
  label: AppText | null;
  description: AppText | null;
  modes: PortMode[];
  default: PortMode;
  hostPort: number | null;
  /** Consecutive ports from `target` on; a range keeps its numbers on the server. */
  count: number;
}

export interface AppTemplate {
  app: AppStoreApp;
  version: string;
  appVersion: string;
  channel: 'stable' | 'beta';
  installable: boolean;
  targets?: AppTarget[];
  readme: AppText | null;
  releaseNotes: AppText | null;
  requires: { modules: string[]; host: string[] };
  resources: { minMemoryMb?: number; minCpus?: number; minDiskGb?: number } | null;
  compatibleOsImages: string[] | null;
  env: AppEnvField[];
  ports: AppTemplatePort[];
  http: Array<{
    name: string;
    service: string;
    port: number;
    label: AppText | null;
    hostname: 'required' | 'optional';
  }>;
  dependencies: Array<{
    name: string;
    app: string;
    version: string | null;
    label: AppText | null;
    bundled: boolean;
    default: 'bundled' | 'app';
    /** Services that are left out when an installed application is used instead. */
    bundledServices?: string[];
  }>;
  /** Suggested resource limits of every service (missing: older API). */
  limits?: Array<ResourceLimits & { service: string }>;
  outputs: Array<{ key: string; label: AppText | null; secret: boolean }>;
  attachNetworks: boolean;
  updatesFrom: string | null;
  lint?: Array<{ rule: string; severity: 'error' | 'warning'; message: string; service?: string }>;
}

export interface AppBindings {
  ports: Record<string, { mode: PortMode; hostPort: number | null; address: string }>;
  http: Record<string, { enabled: boolean; kind: HostnameKind; fqdn: string; grantId?: string; recordName?: string }>;
  dependencies: Record<string, { mode: 'bundled' | 'app'; installationId?: string }>;
  networks: string[];
  /** Limits that differ from the suggestions of the version; missing: the application has none. */
  limits?: Record<string, ResourceLimits>;
}

/** Request shape of the bindings (all optional; the backend fills defaults). */
export interface AppBindingsRequest {
  ports?: Record<string, { mode?: PortMode; hostPort?: number | null; address?: string | null }>;
  http?: Record<
    string,
    { enabled?: boolean; kind?: HostnameKind; grantId?: string; recordName?: string; fqdn?: string }
  >;
  dependencies?: Record<string, { mode?: 'bundled' | 'app'; installationId?: string }>;
  networks?: string[];
  limits?: Record<string, ResourceLimits>;
}

/** More may follow: unknown ones show the sentence of the API. */
export type AppInstallationStatusCode =
  | 'waiting_swarm'
  | 'waiting_store'
  | 'waiting_suspended'
  | 'waiting_volumes'
  | 'waiting_server'
  | 'waiting_deploy'
  | 'services_missing'
  | 'services_down'
  | 'web_entry_missing'
  | 'web_entry_problem'
  | 'deploy_failed'
  | 'step_failed'
  | 'rolled_back'
  | 'rollback_failed'
  | 'data_not_deleted'
  | 'failed';

export interface AppInstallationSwarm {
  id: string;
  name: string | null;
  stackId: string | null;
  /** Volumes that wait for a decision on the swarm page. */
  openVolumes: number;
  /** Names of servers that could not be searched for the data of these volumes, because they do not answer. */
  uncheckedServers: string[];
}

export interface AppInstallation {
  id: string;
  /** Null in a swarm. */
  subscriptionId: string | null;
  itemId: string | null;
  target?: AppTarget;
  swarm?: AppInstallationSwarm | null;
  /** Null in a swarm. */
  serverName?: string | null;
  repositoryId: string | null;
  repositoryName: string;
  app: string;
  title: AppText | null;
  version: string;
  appVersion: string;
  name: string;
  project: string;
  role: 'app' | 'ingress';
  status: AppInstallationStatus;
  statusMessage: string | null;
  /** Reason in a form the console can translate; `statusMessage` is the same as a sentence. */
  statusCode?: AppInstallationStatusCode | null;
  takedownReason: string | null;
  updateAvailable: string | null;
  runningCount: number;
  containerCount: number;
  bindings: AppBindings;
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  /** `settling` (swarms): only waits for its containers, so a change, an entry server or the removal takes its place. */
  pendingOperation: { id: string; kind: AppOperationKind; status: string; settling?: boolean } | null;
  lastDeployedAt: string | null;
  createdAt: string;
}

export interface AppOperation {
  id: string;
  kind: AppOperationKind;
  status: 'waiting' | 'queued' | 'running' | 'succeeded' | 'failed';
  params: Record<string, unknown>;
  error: string | null;
  /** `replaced`: a newer change took over while it waited. */
  errorCode?: AppInstallationStatusCode | 'replaced' | null;
  log: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AppStoreServiceOverview {
  installations: AppInstallation[];
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
  serviceFqdn: string | null;
  serviceHostnameUsedBy: string | null;
  /** Writable DNS Manager domains: subdomains of platform zones and the customer's own zones. */
  dnsGrants: Array<{ id: string; root: string; zoneKind: 'platform' | 'customer'; zoneStatus: string }>;
  /** Random web addresses can be assigned on this service. */
  randomHostnames: boolean;
  limits: { maxInstallations: number };
}

/** What the access choices need to know about a server or a swarm. */
export type AppStoreAccessOverview = Pick<
  AppStoreServiceOverview,
  'installations' | 'serviceFqdn' | 'serviceHostnameUsedBy' | 'dnsGrants' | 'randomHostnames'
>;

export type AppStoreSwarmBlocker = 'store_missing' | 'suspended' | 'dissolving';
export type AppStoreEntryProblem =
  | 'left_swarm'
  | 'server_gone'
  | 'store_missing'
  | 'suspended'
  | 'drained'
  | 'no_address'
  | 'unreachable'
  | 'failed';

/** Why a web address cannot move to another entry server. */
export type AppStoreEntryNameReason = 'name_in_use' | 'domain_missing' | 'no_hostname' | 'no_address' | 'needs_entry';

export interface AppStoreSwarmTarget {
  swarmId: string;
  name: string;
  state: SwarmState;
  available: boolean;
  blocker: AppStoreSwarmBlocker | null;
  compatible: boolean;
  webEntry: boolean;
}

export interface AppStoreWebEntryServer {
  itemId: string;
  subscriptionId: string;
  name: string;
  publicIpv4: string | null;
  state: 'ready' | 'pending' | 'problem';
  problem: AppStoreEntryProblem | null;
  error: string | null;
}

export interface AppStoreWebEntryHostname {
  installationId: string;
  installationName: string;
  endpoint: string;
  kind: HostnameKind;
  fqdn: string;
}

/** Servers that web addresses of a swarm lead to: one with `single` (more modes may follow). */
export interface AppStoreWebEntry {
  mode: 'single';
  servers: AppStoreWebEntryServer[];
  hostnames: AppStoreWebEntryHostname[];
}

export interface AppStoreEntryOption {
  subscriptionId: string;
  itemId: string;
  name: string;
  problem: AppStoreEntryProblem | null;
}

export interface AppStoreSwarmOverview extends AppStoreAccessOverview {
  swarm: { id: string; name: string; state: SwarmState; started: boolean; sharedNetwork: string };
  /** Null: applications can be installed and changed. Removing is always possible. */
  blocker: AppStoreSwarmBlocker | null;
  webEntry: AppStoreWebEntry;
  entryOptions: AppStoreEntryOption[];
  /** DNS: of the entry server (false without one); the others: on every server. */
  modules: AppStoreServiceOverview['modules'];
  suggestedName: string;
  limits: { maxInstallations: number };
}

export type AppStoreAddressKind = 'interconnect' | 'private' | 'public';

/** What installations of a service can bind to (read live from the server). */
export interface AppStoreHostOptions {
  /** Addresses of the server (Network Manager); null when they could not be read. */
  addresses: Array<{ address: string; family: 'ipv4' | 'ipv6'; interface: string; kind: AppStoreAddressKind }> | null;
  /** Existing Docker networks applications can join; null when they could not be read. */
  networks: Array<{ name: string; driver: string; scope: string; internal: boolean; project: string | null }> | null;
  /** Null when the server could not be read. */
  resources?: { cpus: number; memoryBytes: number; limitedMemoryBytes: number } | null;
  /** Free installation name (`adjective-noun`). */
  suggestedName: string;
}

export interface AppStoreServiceTarget {
  subscriptionId: string;
  itemId: string;
  label: string;
  osImage: string | null;
  compatible: boolean;
  modules: { dnsManager: boolean; networkManager: boolean; interconnect: boolean };
}

export interface AppInstallationPreview {
  project: string;
  composeYaml: string;
  env: string;
  origin: string;
  warnings: string[];
  /** Swarms: local data of the installation, with what has to be decided. */
  volumes?: SwarmStackVolume[];
}

export interface AppInstallRequest extends AppBindingsRequest {
  repositoryId: string;
  app: string;
  version: string;
  /** Left out: the server generates a free name. */
  name?: string;
  values?: Record<string, string>;
  /** Swarms: decisions about local data. */
  volumes?: SwarmStackVolumeChoice[];
}

export interface AppChangeRequest extends AppBindingsRequest {
  values?: Record<string, string>;
  regenerate?: string[];
  volumes?: SwarmStackVolumeChoice[];
}

export interface AppStoreRepository {
  id: string;
  name: string;
  url: string;
  ref: string;
  publicKeys: string;
  keysFromSettings: boolean;
  trusted: boolean;
  isDefault: boolean;
  enabled: boolean;
  /** Apps are listed publicly (e.g. on a website). */
  publicListing: boolean;
  /** Apps listed publicly; null: all of them. */
  publicApps: string[] | null;
  appNames: string[];
  status: 'pending' | 'ok' | 'error' | 'untrusted' | 'disabled';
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

export interface AppRepositorySyncResult {
  status: AppStoreRepository['status'];
  error: string | null;
  apps: number;
  versions: number;
  installable: number;
}

/** Colour of a status. */
export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** A translated reason and the sentence of the API as its detail; only the sentence when there is no translation. */
export interface ReasonText {
  text: string;
  detail: string | null;
}

/** What the API says about a refused request. */
export interface StoreErrorBody {
  code?: string;
  problem?: AppStoreEntryProblem;
  hostnames?: Array<{ installationName: string; fqdn: string; reason: string; reasonCode?: string }>;
}

/** What the form about a repository holds. */
export interface RepositoryForm {
  name: string;
  url: string;
  ref: string;
  publicKeys: string;
  enabled: boolean;
  publicListing: boolean;
  /** Null: every app. */
  publicApps: string[] | null;
}
