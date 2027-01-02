import type {
  ConnectionAuthType,
  DeploymentBranchSummary,
  DeploymentProviderWorkflowSummary,
  DeploymentRepositorySummary,
  DeploymentRunConclusion,
  DeploymentRunJobSummary,
  DeploymentRunLogs,
  DeploymentRunStatus,
} from '@forepath/agenstra/shared/util-opencode-config';

/**
 * Secret part of a deployment connection.
 * - `token`: `token` (access token, or API token together with a user name)
 * - `app`: `privateKey` (PEM)
 */
export interface DeploymentConnectionSecrets {
  token?: string;
  privateKey?: string;
}

/** Decrypted connection material handed to a provider (never leaves the controller). */
export interface DeploymentProviderConnection {
  /** Connection id (cache key for minted app tokens). */
  id: string;
  /** Key of the pipeline. */
  provider: string;
  /** Normalized API base URL (no trailing slash) or null for the provider default. */
  baseUrl: string | null;
  authType: ConnectionAuthType;
  appId: string | null;
  installationId: string | null;
  username: string | null;
  secrets: DeploymentConnectionSecrets;
}

/** Provider view of one run, normalized to the shared status / conclusion vocabulary. */
export interface DeploymentProviderRunSnapshot {
  /** Null while the provider has not assigned a run yet (e.g. GitHub dispatch without run details). */
  providerRunId: string | null;
  name: string | null;
  status: DeploymentRunStatus;
  conclusion: DeploymentRunConclusion | null;
  ref: string | null;
  sha: string | null;
  url: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
}

export interface DeploymentProviderTriggerRequest {
  repository: string;
  workflow: string | null;
  ref: string;
  inputs: Record<string, string>;
}

export interface DeploymentDispatchedRunRequest {
  repository: string;
  workflow: string;
  ref: string;
  dispatchedAt: Date;
}

export interface DeploymentProviderTestResult {
  ok: boolean;
  message?: string;
}

/**
 * CI/CD provider adapter. Implementations must:
 * - URL-encode every caller supplied path segment (repository, workflow, ref, run / job ids)
 * - apply request timeouts and never include secrets in thrown messages
 * - cap returned logs to `maxBytes` (tail) and report truncation
 * - throw `BadRequestException` / `NotFoundException` / `BadGatewayException` (provider errors) from `@nestjs/common`
 */
export interface DeploymentPipelineProvider {
  /** Key of the contributor. It is stored with each connection, so it never changes. */
  readonly provider: string;
  /** Name for people, for example in messages. */
  readonly displayName: string;
  /** Bootstrap icon without `bi-`. */
  readonly icon?: string;
  /** Ways to sign in; the first one is the default. */
  readonly authTypes: readonly ConnectionAuthType[];
  /** True when there is no public instance, so that every connection needs the address of one. */
  readonly requiresBaseUrl?: boolean;
  /** True when a token only works together with the name of its user. */
  readonly requiresUsername?: boolean;
  /** Refusal of a deployment without a workflow. Only for pipelines that cannot start without one. */
  readonly missingWorkflowMessage?: string;

  testConnection(connection: DeploymentProviderConnection): Promise<DeploymentProviderTestResult>;

  listRepositories(connection: DeploymentProviderConnection, search?: string): Promise<DeploymentRepositorySummary[]>;

  listBranches(connection: DeploymentProviderConnection, repository: string): Promise<DeploymentBranchSummary[]>;

  listWorkflows(
    connection: DeploymentProviderConnection,
    repository: string,
  ): Promise<DeploymentProviderWorkflowSummary[]>;

  trigger(
    connection: DeploymentProviderConnection,
    request: DeploymentProviderTriggerRequest,
  ): Promise<DeploymentProviderRunSnapshot>;

  /**
   * Finds the run that a trigger has created, for systems that do not name it at once. Without this, recent runs are
   * compared.
   */
  resolveDispatchedRun?(
    connection: DeploymentProviderConnection,
    request: DeploymentDispatchedRunRequest,
  ): Promise<DeploymentProviderRunSnapshot | null>;

  getRun(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentProviderRunSnapshot>;

  /** Recent runs of a workflow (newest first), used to sync externally started runs into the history. */
  listRuns(
    connection: DeploymentProviderConnection,
    request: { repository: string; workflow: string | null; limit: number },
  ): Promise<DeploymentProviderRunSnapshot[]>;

  listJobs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
  ): Promise<DeploymentRunJobSummary[]>;

  getRunLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs>;

  getJobLogs(
    connection: DeploymentProviderConnection,
    repository: string,
    providerRunId: string,
    jobId: string,
    maxBytes: number,
  ): Promise<DeploymentRunLogs>;

  cancelRun(connection: DeploymentProviderConnection, repository: string, providerRunId: string): Promise<void>;
}
