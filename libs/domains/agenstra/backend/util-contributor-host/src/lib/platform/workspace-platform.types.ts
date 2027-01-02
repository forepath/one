/** Who may do what in a workspace. `request` is the request of the route. */
export interface WorkspaceAccessApi {
  /** Throws `ForbiddenException` unless the user may change the configuration of the workspace. */
  ensureManagementAccess(clientId: string, request: object | undefined): Promise<void>;
  /** Throws `ForbiddenException` unless the user is an administrator. */
  ensureAdministrator(request: object | undefined): void;
  /** Missing when an API key was used. */
  findUserId(request: object | undefined): string | undefined;
}

export interface WorkspaceEnvironment {
  id: string;
}

export interface WorkspacesApi {
  findAllIds(): Promise<string[]>;
}

/** Environments of a workspace, as its agent manager reports them. */
export interface WorkspaceEnvironmentsApi {
  getClientAgents(clientId: string, limit?: number, offset?: number): Promise<WorkspaceEnvironment[]>;
}

/** A request to the agent manager of a workspace. Paths and bodies belong to the contributor in the manager. */
export interface AgentManagerRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path below `/api/agents/<id>/`, already encoded. */
  path: string;
  data?: unknown;
  /** Names the request in the log and in errors: `Acme config proxy`. */
  label: string;
}

export interface AgentManagerApi {
  /**
   * Signs in and checks the address and the certificate. Throws `NotFoundException`, `ConflictException` (busy, try again
   * later) or `BadRequestException` with the message of the agent manager.
   */
  requestForAgent<T>(clientId: string, agentId: string, request: AgentManagerRequest): Promise<T>;
}

export interface EnvironmentFileEntry {
  name: string;
  type: 'file' | 'directory';
  path: string;
}

/** Files in the containers of environments, also outside of the working directory. */
export interface EnvironmentFilesApi {
  listSystemDirectory(clientId: string, agentId: string, path: string): Promise<EnvironmentFileEntry[]>;
  createSystemFileOrDirectory(
    clientId: string,
    agentId: string,
    path: string,
    entry: { type: 'file' | 'directory' },
  ): Promise<void>;
  writeSystemFile(
    clientId: string,
    agentId: string,
    path: string,
    content: Buffer,
    options?: { contentType?: string },
  ): Promise<void>;
  deleteSystemFileOrDirectory(clientId: string, agentId: string, path: string): Promise<void>;
}

/** Layer of the configuration: for all workspaces, for one, or for one environment. */
export type ConfigurationLayer = 'global' | 'workspace' | 'environment';

/** What was changed. Only names, never values: they can contain secrets or internal addresses. */
export interface ConfigurationUpdatedNotice {
  layer: ConfigurationLayer;
  clientId?: string | null;
  agentId?: string | null;
  changedRoots: string[];
  /** Those of `changedRoots` that decide about security. */
  securityRootsChanged: string[];
  locksChanged: boolean;
  secretKeysChanged: string[];
  /** Paths of files. */
  changedFiles?: string[];
  updatedByUserId?: string | null;
}

/** A change did not reach an environment and is not simply waiting. */
export interface ConfigurationSyncFailedNotice {
  clientId: string;
  agentId: string;
  revision?: string | null;
  target: 'config' | 'files';
  /** General code. The message of the error can contain paths and names of hosts. */
  code: string;
}

export interface EgressPolicyNotice {
  agentId: string;
  mode: string;
  revision?: string | null;
  error?: string | null;
}

/** Webhooks, messages and emails about the configuration of environments. */
export interface ConfigurationNoticesApi {
  publishAgentConfigUpdated(notice: ConfigurationUpdatedNotice): void;
  publishAgentConfigSyncFailed(notice: ConfigurationSyncFailedNotice): void;
  publishEgressPolicy(
    type: 'egress.policy_applied' | 'egress.policy_failed',
    clientId: string,
    notice: EgressPolicyNotice,
  ): void;
}
