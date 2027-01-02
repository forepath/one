export type BackupTargetType = 's3' | 'sftp' | 'ftps' | 'ftp' | 'webdav';
export type BackupMode = 'incremental' | 'full';
export type BackupFullInterval = 'never' | 'weekly' | 'monthly' | 'quarterly';
export type BackupFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';
export type BackupPlanState = 'ok' | 'waiting_target' | 'disabled' | 'never_run' | 'failed' | 'overdue' | 'running';
export type BackupStatus = 'queued' | 'running' | 'succeeded' | 'warning' | 'failed' | 'canceled';
export type BackupRestoreStatus = BackupStatus | 'waiting' | 'finishing';
export type BackupRestoreScope = 'server' | 'files' | 'volumes' | 'projects' | 'dump';

export type BackupTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface BackupTargetConfig {
  host?: string;
  port?: number;
  username?: string;
  path?: string;
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  pathStyle?: boolean;
  url?: string;
  hostKeys?: string[];
  implicitTls?: boolean;
}

export interface BackupTargetCredentials {
  password?: string;
  privateKey?: string;
  passphrase?: string;
  secretAccessKey?: string;
}

export interface BackupTarget {
  id: string;
  userId: string;
  name: string;
  type: BackupTargetType;
  config: BackupTargetConfig;
  storedCredentials: string[];
  unencrypted: boolean;
  hostKeyFingerprints: string[];
  isDefault: boolean;
  status: 'unverified' | 'verified' | 'failed';
  lastVerifiedAt: string | null;
  lastError: string | null;
  planCount: number;
  backupCount: number;
  createdAt: string;
}

export interface BackupTargetInput {
  name: string;
  type: BackupTargetType;
  config: BackupTargetConfig;
  credentials?: BackupTargetCredentials;
  isDefault?: boolean;
  userId?: string;
}

export interface BackupSchedule {
  frequency: BackupFrequency;
  everyHours?: number;
  time: string;
  weekday?: number;
  dayOfMonth?: number;
  timezone: string;
}

export interface BackupContents {
  entireServer: boolean;
  paths: string[];
  excludes: string[];
  projects: string[];
  volumes: string[];
  applications: string[];
}

export interface BackupPlanInput {
  name: string;
  enabled: boolean;
  targetId: string | null;
  mode: BackupMode;
  fullInterval: BackupFullInterval;
  schedule: BackupSchedule;
  contents: BackupContents;
  retention: { daily: number; weekly: number; monthly: number };
  stopContainers: boolean;
  pauseContainers: boolean;
  /** Longest pause in seconds. */
  maxPauseSeconds: number;
}

export interface BackupPlan extends BackupPlanInput {
  id: string;
  subscriptionId: string;
  subscriptionItemId: string;
  effectiveTargetId: string | null;
  effectiveTargetName: string | null;
  state: BackupPlanState;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
}

export interface BackupServiceOverview {
  userId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  hasTarget: boolean;
  toolsStatus: 'installing' | 'ready' | 'failed' | 'unknown';
  containerManager: boolean;
  applicationStore: boolean;
  suspended: boolean;
  plans: BackupPlan[];
}

export interface BackupContentOptions {
  projects: Array<{ name: string; owner: string | null; running: boolean }> | null;
  volumes: Array<{ name: string; inUse: boolean }> | null;
  applications: Array<{ id: string; name: string; project: string }> | null;
}

export interface BackupServiceRow {
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
}

export interface Backup {
  id: string;
  userId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  serviceAvailable: boolean;
  planId: string | null;
  planName: string | null;
  targetId: string | null;
  targetName: string | null;
  kind: 'backup' | 'safety';
  trigger: 'schedule' | 'manual' | 'restore';
  mode: BackupMode;
  status: BackupStatus;
  contents: BackupContents;
  filesTotal: number | null;
  bytesTotal: number | null;
  bytesAdded: number | null;
  progress: number | null;
  warnings: string[];
  error: string | null;
  deleting: boolean;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface BackupDetail extends Backup {
  log: string | null;
  system: { id: string | null; version: string | null; arch: string | null } | null;
  containersStopped: boolean;
  pausedSeconds: number | null;
  projects: Array<{ name: string; volumes: string[] }>;
  volumes: string[];
  /** Readable names of locked swarm volumes, by volume name. */
  volumeLabels: Record<string, string>;
  looseContainers: string[];
  dumps: Array<{ id: string; engine: string; container: string | null; project: string | null; file: string }>;
}

export interface BackupBrowseEntry {
  name: string;
  path: string;
  type: 'dir' | 'file' | 'symlink' | 'other';
  size: number | null;
  modifiedAt: string | null;
}

export interface BackupBrowseResult {
  path: string;
  entries: BackupBrowseEntry[];
  truncated: boolean;
}

export interface BackupRestoreInput {
  subscriptionItemId: string;
  scope: BackupRestoreScope;
  entries: string[];
  folder: string | null;
  importDatabases: boolean;
  overwrite: boolean;
  safetyBackup: boolean;
}

export interface BackupRestore {
  id: string;
  runId: string;
  subscriptionId: string;
  subscriptionItemId: string;
  serviceName: string;
  sourceServiceName: string | null;
  selection: Omit<BackupRestoreInput, 'subscriptionItemId' | 'safetyBackup'>;
  safetyRunId: string | null;
  status: BackupRestoreStatus;
  warnings: string[];
  error: string | null;
  log: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface BackupPage<T> {
  items: T[];
  total: number;
}

export interface BackupListQuery {
  search?: string;
  subscriptionItemId?: string | null;
  userId?: string | null;
  limit?: number;
  offset?: number;
}

export interface BackupRecoveryKit {
  serviceName: string;
  subscriptionItemId: string;
  createdAt: string;
  resticVersion: string;
  sets: Array<{
    targetName: string;
    targetType: BackupTargetType;
    config: BackupTargetConfig;
    folder: string;
    password: string;
    createdAt: string;
  }>;
}

/** Changes of a target. Empty credentials keep the stored ones. */
export type BackupTargetChanges = Pick<BackupTargetInput, 'name' | 'config' | 'credentials'>;
