import type {
  EffectiveEgressPolicy,
  EffectivePlatformSecurityPolicy,
} from '@forepath/agenstra/shared/util-opencode-config';

export type ConfigurationLayer = 'global' | 'workspace' | 'agent';

/** Whose configuration is meant. */
export interface ConfigurationTarget {
  layer: ConfigurationLayer;
  clientId: string | null;
  agentId: string | null;
}

export interface InheritedAdditiveDto {
  path: string;
  keys?: string[];
  items?: unknown[];
}

export interface OpencodeConfigDto {
  config: Record<string, unknown>;
  /** Raw JSON overrides for this layer (merged over `config`). */
  overrides?: Record<string, unknown>;
  /** Explicit locks authored on this layer (global / workspace). */
  locks?: string[];
  secretKeys: string[];
  effective?: Record<string, unknown>;
  lockedPaths?: string[];
  inheritedAdditive?: InheritedAdditiveDto[];
  /** Effective platform security policy (Security → Web traffic / Message filters) with provenance. */
  platformPolicy?: EffectivePlatformSecurityPolicy;
  /** Egress guard status (environment layer only). */
  egress?: AgentEgressStatusDto;
  /** Whether the latest configuration reached the Environment's worker (environment layer only). */
  sync?: OpencodeConfigSyncSummaryDto | null;
  /** Effective `model_allow` entries OpenCode will not offer (models.dev status). Warning only. */
  unavailableModels?: Array<{ ref: string; reason: 'deprecated' | 'alpha' }>;
  updatedAt?: string;
}

/** Durable sync state of an Environment's effective OpenCode configuration. */
export interface OpencodeConfigSyncSummaryDto {
  syncStatus: 'pending' | 'synced' | 'failed';
  lastError?: string | null;
  lastSyncedAt?: string | null;
  /** Whitelisted `provider/model` refs the worker's OpenCode did not offer after the last successful sync. */
  unavailableModels?: string[] | null;
}

/** Egress guard (web traffic filtering) status of an environment. */
export interface AgentEgressStatusDto {
  status: 'inactive' | 'active' | 'failed';
  mode: EffectiveEgressPolicy['mode'];
  guardContainerId: string | null;
  policyRevision: string | null;
  appliedAt: string | null;
  lastError: string | null;
  guard?: {
    running: boolean;
    startedAt: string | null;
    activeRevision: string | null;
    proxyRunning: boolean;
    dnsRunning: boolean;
  };
}

export interface UpsertOpencodeConfigPayload {
  config?: Record<string, unknown> | null;
  /** Raw JSON patch merged over `config`; empty object clears overrides when provided. */
  overrides?: Record<string, unknown> | null;
  /** Explicit locks for lower layers (global / workspace only). */
  locks?: string[] | null;
  secrets?: Record<string, string> | null;
}

export interface OpencodeAgentInfoDto {
  name: string;
  description?: string;
  mode: 'subagent' | 'primary' | 'all';
  builtIn: boolean;
  prompt?: string;
  model?: {
    modelID: string;
    providerID: string;
  };
  temperature?: number;
  color?: string;
}

export interface OpencodeAgentsListDto {
  agents: OpencodeAgentInfoDto[];
}

export interface OpencodeCommandInfoDto {
  name: string;
  description?: string;
  agent?: string;
  model?: string;
  subtask?: boolean;
  source?: 'command' | 'mcp' | 'skill';
}

export interface OpencodeCommandsListDto {
  commands: OpencodeCommandInfoDto[];
}

export type OpencodeMcpRuntimeStatus = 'connected' | 'disabled' | 'failed' | 'needs_auth' | 'needs_client_registration';

export interface OpencodeMcpServerStatusDto {
  name: string;
  status: OpencodeMcpRuntimeStatus;
  error?: string;
}

export interface OpencodeMcpStatusListDto {
  servers: OpencodeMcpServerStatusDto[];
}

export interface OpencodeMcpAuthStartDto {
  authorizationUrl: string;
  oauthState?: string;
}

/** Authorization response copied from the browser; `state` (and `iss`) must belong to the started flow. */
export interface OpencodeMcpAuthCallbackPayload {
  code: string;
  state: string;
  iss?: string;
}

export interface OpencodeProviderDto {
  id: string;
  name: string;
  env: string[];
  models: Array<{ id: string; name: string }>;
  npm?: string;
  api?: string;
}

export interface OpencodeProvidersListDto {
  providers: OpencodeProviderDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface OpencodeCatalogListParams {
  search?: string;
  limit?: number;
  offset?: number;
}

export interface OpencodeMcpServerDto {
  name: string;
  title: string;
  description: string;
  version: string;
  status: string;
  websiteUrl?: string;
  packages: unknown[];
  remotes: unknown[];
  repository?: Record<string, unknown>;
  publishedAt?: string;
  registryUpdatedAt?: string;
}

export interface OpencodeMcpServersListDto {
  servers: OpencodeMcpServerDto[];
  total: number;
  limit: number;
  offset: number;
}
