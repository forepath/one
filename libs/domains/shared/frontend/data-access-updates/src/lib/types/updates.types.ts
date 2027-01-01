export type UpdateState = 'up_to_date' | 'update_available' | 'unknown';

export type DependencyHealthStatus = 'healthy' | 'degraded' | 'unknown' | 'not_applicable';

export type UpdateCheckStatus = 'success' | 'failed' | 'pending' | 'unknown';

export type ProductScope = 'agenstra' | 'decabill';

export interface InstanceDependencyHealth {
  redis: DependencyHealthStatus;
  queue: DependencyHealthStatus;
  database: DependencyHealthStatus;
  opensearch: DependencyHealthStatus;
}

export interface ChangelogEntry {
  text: string;
  scope: 'product' | 'shared';
  product?: ProductScope;
  category?: string;
}

export interface ScopedChangelog {
  product: ChangelogEntry[];
  shared: ChangelogEntry[];
}

export interface ReleaseSnapshot {
  tagName: string;
  name: string;
  body: string;
  htmlUrl: string;
  publishedAt: string;
  changelog: ChangelogEntry[];
  scopedChangelog: ScopedChangelog;
}

/** `unreachable`: missed three checks in a row. `unknown`: never checked, or too old to report its state. */
export type ServiceState = 'online' | 'limited' | 'unreachable' | 'unknown';

export interface ServiceInstanceRecord {
  instanceId: string;
  serviceName: string;
  role: string;
  hostname: string;
  installedVersion: string;
  updateState: UpdateState;
  lastHeartbeatAt: string;
  dependencies: InstanceDependencyHealth;
  state: ServiceState;
  unreachableSince: string | null;
  label?: string;
  problem?: string;
}

export interface UpdatesStatusSummary {
  installedVersion: string;
  latestVersion: string | null;
  updateState: UpdateState;
  lastCheckAt: string | null;
  lastCheckStatus: UpdateCheckStatus;
  instanceCount: number;
  outdatedInstanceCount: number;
}

export interface UpdatesFullState extends UpdatesStatusSummary {
  release: ReleaseSnapshot | null;
  instances: ServiceInstanceRecord[];
  scopedChangelog: ScopedChangelog;
}

export interface UpdateCheckTriggerResult {
  jobId: string;
  enqueuedAt: string;
}
