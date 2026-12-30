/** Localized text of a template (`de` optional). */
export interface AppText {
  en: string;
  de?: string;
}

export type PortMode = 'private' | 'localhost' | 'address' | 'public';
export type HostnameKind = 'service' | 'random' | 'dns' | 'custom';
export type AppInstallationStatus =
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
  }>;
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
}

export interface AppInstallation {
  id: string;
  subscriptionId: string;
  itemId: string;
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
  takedownReason: string | null;
  updateAvailable: string | null;
  runningCount: number;
  containerCount: number;
  bindings: AppBindings;
  values: Record<string, string>;
  outputs: Array<{ key: string; value: string; secret: boolean }>;
  pendingOperation: { id: string; kind: AppOperationKind; status: string } | null;
  lastDeployedAt: string | null;
  createdAt: string;
}

export interface AppOperation {
  id: string;
  kind: AppOperationKind;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  params: Record<string, unknown>;
  error: string | null;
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

export type AppStoreAddressKind = 'interconnect' | 'private' | 'public';

/** What installations of a service can bind to (read live from the server). */
export interface AppStoreHostOptions {
  /** Addresses of the server (Network Manager); null when they could not be read. */
  addresses: Array<{ address: string; family: 'ipv4' | 'ipv6'; interface: string; kind: AppStoreAddressKind }> | null;
  /** Existing Docker networks applications can join; null when they could not be read. */
  networks: Array<{ name: string; driver: string; scope: string; internal: boolean; project: string | null }> | null;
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
}

export interface AppInstallRequest extends AppBindingsRequest {
  repositoryId: string;
  app: string;
  version: string;
  /** Left out: the server generates a free name. */
  name?: string;
  values?: Record<string, string>;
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
