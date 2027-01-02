import type {
  HostIsolationCapabilitiesDto,
  IsolationLevel,
  IsolationLevelCapabilityDto,
} from '@agenstra/containers-api';

/** A workspace as other areas see it. The credentials of its agent manager stay in the area. */
export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly endpoint: string;
  /** `api_key`, `oidc` or `mtls`. */
  readonly authenticationType: string;
  /** Who created it. Missing when an API key was used. */
  readonly userId?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Who wants to do something. Everything is missing for requests without an account. */
export interface WorkspaceCaller {
  readonly userId?: string;
  readonly userRole?: string;
  /** An API key may do everything. */
  readonly isApiKeyAuth: boolean;
  /** How the account signed in. Access tokens (`pat`) never get the rights of an administrator. */
  readonly amr?: string[];
}

export interface WorkspaceAssistantType {
  type: string;
  displayName: string;
  capabilities: {
    transport?: string;
    supportsChat: boolean;
    supportsStreaming: boolean;
    supportsToolEvents: boolean;
    supportsQuestions: boolean;
  };
}

/** What the agent manager of a workspace says about itself. */
export interface WorkspaceHostConfiguration {
  gitRepositoryUrl?: string;
  gitRepositorySetupMode?: string;
  agentTypes: WorkspaceAssistantType[];
  /** Missing for agent managers from before the isolation levels. */
  isolation?: HostIsolationCapabilitiesDto;
}

/** Which isolation levels the computer of a workspace offers. */
export interface WorkspaceIsolation {
  /** False for agent managers that know no levels. They run everything with standard Docker. */
  supported: boolean;
  /** Strongest level that is ready. `null` when the computer cannot run any environment. */
  recommendedLevel: IsolationLevel | null;
  /** Levels that are ready, strongest first. */
  availableLevels: IsolationLevel[];
  levels: Record<IsolationLevel, IsolationLevelCapabilityDto>;
  /** Comes back with a new environment, so that nobody chooses from an old list. */
  revision: string | null;
  probedAt: string | null;
  probing: boolean;
  /** The agent manager did not answer, this is what it said last. */
  stale: boolean;
}

/** Answer of the routes for workspaces. */
export interface WorkspaceAnswer {
  id: string;
  name: string;
  description?: string;
  endpoint: string;
  authenticationType: string;
  /** Without the private key, which never leaves the server. */
  mtlsCertificate?: { fingerprint256: string; commonName?: string; validTo: string };
  config?: WorkspaceHostConfiguration;
  isolation?: WorkspaceIsolation;
  isAutoProvisioned: boolean;
  /** The caller may change settings, environments and variables of the workspace. */
  canManageWorkspaceConfiguration: boolean;
  /** Only for administrators: other workspaces with the same agent manager. They can read each other's files. */
  sharedManagerWorkspaceCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewWorkspace {
  name: string;
  description?: string;
  endpoint: string;
  /** `api_key`, `oidc` or `mtls`. */
  authenticationType: string;
  apiKey?: string;
  oidcClientId?: string;
  oidcClientSecret?: string;
  oidcIssuer?: string;
  oidcScope?: string;
  mtlsCertificate?: string;
  mtlsPrivateKey?: string;
}

/** The only answer with the API key. */
export interface NewWorkspaceAnswer extends WorkspaceAnswer {
  apiKey?: string;
}
