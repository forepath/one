import type {
  AgentManagerAnswer,
  AgentManagerCall,
  AgentManagerConnection,
  AgentManagerRequestOptions,
  AgentManagerResponseOptions,
  CallLogger,
  EnvironmentRequest,
} from './types/agent-manager-call.types';
import type { CreatedEnvironment, CreationIsolationPlan, IsolationRequest } from './types/isolation-plan.types';
import type { NewWorkspace, NewWorkspaceAnswer, WorkspaceCaller, WorkspaceRecord } from './types/workspace.types';

/** Reads workspaces without any check of the access. */
export interface WorkspacesApi {
  findById(id: string): Promise<WorkspaceRecord | null>;
  /** Throws `NotFoundException`. */
  getById(id: string): Promise<WorkspaceRecord>;
  /** In the order of `ids`. Unknown ones are left out. */
  listByIds(ids: string[]): Promise<WorkspaceRecord[]>;
  listIds(): Promise<string[]>;
  /** Only with the fields that the copy for statistics needs. */
  listForStatistics(): Promise<Pick<WorkspaceRecord, 'id' | 'name' | 'endpoint' | 'authenticationType'>[]>;
  count(): Promise<number>;
}

/** Who may do what in a workspace. `request` is the request of the route. */
export interface WorkspaceAccessApi {
  /** Throws `ForbiddenException` unless the user may see the workspace. */
  ensureReadAccess(clientId: string, request: object | undefined): Promise<void>;
  /** Throws `ForbiddenException` unless the user may change the configuration of the workspace. */
  ensureManagementAccess(clientId: string, request: object | undefined): Promise<void>;
  /** Throws `ForbiddenException` unless the user is an administrator. */
  ensureAdministrator(request: object | undefined): void;
  /** Missing when an API key was used. */
  getUserId(request: object | undefined): string | undefined;
  /** All workspaces for API keys and administrators, otherwise the own ones and those with a membership. */
  getAccessibleClientIds(
    userId?: string,
    userRole?: string,
    isApiKeyAuth?: boolean,
    options?: { amr?: string[] },
  ): Promise<string[]>;
}

/** Creates and removes workspaces for other areas. They check the access themselves. */
export interface WorkspaceAdministrationApi {
  /** Throws `BadRequestException` when the name is taken or the sign-in is not complete. */
  create(workspace: NewWorkspace, caller: WorkspaceCaller): Promise<NewWorkspaceAnswer>;
  /** Throws `ForbiddenException` unless the caller may change the workspace. */
  remove(id: string, caller: WorkspaceCaller): Promise<void>;
  /** What another area adds to the answer has changed, so open consoles load the workspace again. */
  announceChange(id: string): void;
}

/**
 * Which agents belong to a workspace. Several workspaces can share one agent manager, which knows the agents of all of
 * them, so everything that passes through the controller is limited to the agents of the workspace.
 */
export interface WorkspaceAgentsApi {
  isMember(clientId: string, agentId: string): Promise<boolean>;
  /** Keeps the order. */
  filterMembers<T extends { id: string }>(clientId: string, agents: T[]): Promise<T[]>;
  /** The credentials of the agent were stored or deleted: ask again. */
  forget(clientId: string, agentId: string): void;
  /** An agent without an id yet belongs to the workspace by its name until the returned function is called. */
  trackCreate(clientId: string, agentName: string): () => void;
  isPendingCreate(clientId: string, agentName: string | null | undefined): boolean;
  concernsWorkspace(clientId: string, entry: { agentId?: string | null; agentName?: string | null }): Promise<boolean>;
}

/** Isolation of new environments. */
export interface WorkspaceIsolationApi {
  /**
   * Checks the choice against what the computer offers now. Throws `BadRequestException`, `ConflictException` or
   * `ServiceUnavailableException`. A level that somebody chose is never replaced by another one.
   */
  planCreation(clientId: string, request: IsolationRequest, userId?: string): Promise<CreationIsolationPlan>;
  notifyCreated(clientId: string, plan: CreationIsolationPlan, created: CreatedEnvironment): void;
  notifyCreationFailed(clientId: string, plan: CreationIsolationPlan, agentName: string, error: unknown): void;
}

/** The only way to the agent manager of a workspace. It checks the address and the certificate and signs in. */
export interface AgentManagerApi {
  connect(clientId: string, options?: { anonymous?: boolean }): Promise<AgentManagerConnection>;
  /** The body of the answer. Refused and failed calls become errors for the user, see the options. */
  request<T>(
    target: string | AgentManagerConnection,
    call: AgentManagerCall,
    options: AgentManagerRequestOptions<T>,
  ): Promise<T>;
  /** Like `request`, for callers that also need the status and the headers. */
  requestResponse<T>(
    clientId: string,
    call: AgentManagerCall,
    options: AgentManagerResponseOptions,
  ): Promise<AgentManagerAnswer<T>>;
}

/** Requests of contributors. The host API offers it under its own name. */
export interface EnvironmentRequestsApi {
  requestForAgent<T>(clientId: string, agentId: string, request: EnvironmentRequest): Promise<T>;
}

/** For the live connections to agent managers. `Agent` is the one of `node:http`. */
export interface AgentManagerSocketsApi<Agent = unknown> {
  /** Value of the header `Authorization`. Ask again for every connection, because it expires. */
  getAuthorization(clientId: string): Promise<string>;
  /** Throws `BadRequestException` for addresses that the operator does not allow. */
  assertAddress(endpoint: string): Promise<void>;
  /** Checks of the certificate, and an agent that only connects to public addresses. */
  secure(url: string, logger: CallLogger): { rejectUnauthorized: boolean; agent: Agent };
}

/** The state of every connected agent manager. */
export interface AgentManagerStatesApi {
  /** Asks all of them now. */
  refreshRemoteInstances(): Promise<void>;
}
