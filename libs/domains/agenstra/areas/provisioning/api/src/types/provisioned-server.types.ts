import type { GitRepositorySetupMode } from '@agenstra/agents-api';
import type { WorkspaceAnswer } from '@agenstra/workspaces-api';

/** What the user chooses for a new server and the workspace on it. */
export interface NewServer {
  providerType: string;
  serverType: string;
  name: string;
  description?: string;
  location?: string;
  /** `api_key` or `oidc`. Client certificates need an authority of the operator. */
  authenticationType: string;
  /** Created if it is missing. */
  apiKey?: string;
  /** The application signs in with this client. */
  oidcClientId?: string;
  /** Never sent to the server and never returned. */
  oidcClientSecret?: string;
  /** Default: the OpenID provider of the application. */
  oidcIssuer?: string;
  oidcScope?: string;
  /** For the environments on the server. */
  gitRepositorySetupMode?: GitRepositorySetupMode;
  gitRepositoryUrl?: string;
  gitUsername?: string;
  gitToken?: string;
  gitPassword?: string;
  gitPrivateKey?: string;
  agentDefaultImage?: string;
  /** `true` or `false`. */
  autoEnrichEnabledGlobal?: string;
  autoEnrichVectorMaxCosineDistance?: number;
}

/** Answer after a server was ordered: the new workspace with its server. */
export interface ProvisionedWorkspace extends WorkspaceAnswer {
  providerType: string;
  serverId: string;
  serverName: string;
  publicIp: string;
  privateIp?: string;
  /** As the cloud calls it, for example `running`. */
  serverStatus: string;
}

/** The server of a workspace, as the cloud describes it now. */
export interface ServerInformation {
  serverId: string;
  serverName?: string;
  publicIp?: string;
  privateIp?: string;
  /** Missing when the cloud is no longer part of the application. The rest is what was stored then. */
  serverStatus?: string;
  providerType: string;
}

/** Which server belongs to which workspace. */
export interface ProvisionedServerRecord {
  readonly id: string;
  readonly clientId: string;
  readonly providerType: string;
  /** Name of the server at the cloud. */
  readonly serverId: string;
  readonly serverName?: string;
  readonly publicIp?: string;
  readonly privateIp?: string;
  /** JSON of what the cloud says about it, such as the region. */
  readonly providerMetadata?: string;
}
